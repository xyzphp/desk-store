package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/xyzphp/desk-store/sdk/appkit"
)

const (
	tableName = "wall_projects"
	pageSize  = 30
)

var (
	projectID = regexp.MustCompile(`^[0-9a-f]{32}$`)
	swatch    = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)
)

type project struct {
	Name         string              `json:"name"`
	Cols         int                 `json:"cols"`
	Rows         int                 `json:"rows"`
	Size         float64             `json:"size"`
	GapMM        float64             `json:"gapMM"`
	Spaced       bool                `json:"spaced"`
	Palette      int                 `json:"palette"`
	CustomColors map[string][]string `json:"customColors"`
	Template     *int                `json:"template,omitempty"`
	Pixels       []int               `json:"pixels"`
	Completed    []int               `json:"completed"`
}

func (p *project) valid() bool {
	p.Name = strings.TrimSpace(p.Name)
	if p.Name == "" || utf8.RuneCountInString(p.Name) > 50 || strings.ContainsRune(p.Name, 0) ||
		p.Cols < 1 || p.Cols > 100 || p.Rows < 1 || p.Rows > 100 ||
		p.Size < 1 || p.Size > 30 || p.GapMM < 0.1 || p.GapMM > 30 ||
		p.Palette < 0 || p.Palette >= 6 || p.Template != nil && (*p.Template < 0 || *p.Template >= 20) {
		return false
	}
	count := p.Cols * p.Rows
	if len(p.Pixels) != count*9 || len(p.Completed) > count {
		return false
	}
	for _, pixel := range p.Pixels {
		if pixel < 0 || pixel >= 6 {
			return false
		}
	}
	seen := make([]bool, count)
	for _, i := range p.Completed {
		if i < 0 || i >= count || seen[i] {
			return false
		}
		seen[i] = true
	}
	for key, colors := range p.CustomColors {
		if len(key) != 1 || key[0] < '0' || key[0] > '5' || len(colors) != 6 {
			return false
		}
		for _, color := range colors {
			if !swatch.MatchString(color) {
				return false
			}
		}
	}
	return true
}

func list(c *appkit.Context) {
	offset := 0
	if raw := c.Query().Get("offset"); raw != "" {
		var err error
		offset, err = strconv.Atoi(raw)
		if err != nil || offset < 0 || offset > 100000 {
			c.Error(400, "invalid_offset")
			return
		}
	}
	result, err := appkit.Me().Table(tableName).Select(appkit.SelectOptions{
		Columns: []string{"id", "name", "cols", "row_count", "done_count", "revision"},
		Order:   []appkit.Order{{Column: "updated_at", Desc: true}, {Column: "id"}},
		Limit:   pageSize + 1, Offset: offset,
	})
	if err != nil {
		c.Error(500, "read_failed")
		return
	}
	items := make([]map[string]any, 0, pageSize)
	for _, row := range result.Rows[:min(len(result.Rows), pageSize)] {
		items = append(items, map[string]any{
			"id": row[0], "name": row[1], "cols": row[2], "rows": row[3], "done": row[4], "revision": row[5],
		})
	}
	c.JSON(200, map[string]any{"items": items, "more": len(result.Rows) > pageSize})
}

func read(id string) (int64, string, error) {
	where := appkit.Eq("id", id)
	res, err := appkit.Me().Table(tableName).Select(appkit.SelectOptions{
		Columns: []string{"revision", "project_json"}, Where: &where, Limit: 1,
	})
	if err != nil || len(res.Rows) == 0 {
		return 0, "", err
	}
	rev, revOK := res.Rows[0][0].(int64)
	data, dataOK := res.Rows[0][1].(string)
	if !revOK || !dataOK || !json.Valid([]byte(data)) {
		return 0, "", errors.New("invalid stored project")
	}
	return rev, data, nil
}

func get(c *appkit.Context, id string) {
	rev, data, err := read(id)
	if err != nil {
		c.Error(500, "read_failed")
	} else if rev == 0 {
		c.Error(404, "not_found")
	} else {
		c.JSON(200, map[string]any{"revision": rev, "project": json.RawMessage(data)})
	}
}

func update(c *appkit.Context, id string) {
	var input struct {
		Revision *int64  `json:"revision"`
		Project  project `json:"project"`
	}
	body, err := c.Body()
	if err != nil || len(body) > 256<<10 {
		c.Error(413, "invalid_size")
		return
	}
	decoder := json.NewDecoder(bytes.NewReader(body))
	decoder.DisallowUnknownFields()
	if decoder.Decode(&input) != nil || decoder.Decode(new(any)) != io.EOF ||
		input.Revision == nil || *input.Revision < 0 || *input.Revision >= 1<<53-1 || !input.Project.valid() {
		c.Error(400, "invalid_project")
		return
	}
	p, revision := input.Project, *input.Revision
	data, err := json.Marshal(p)
	if err != nil {
		c.Error(400, "invalid_project")
		return
	}
	table := appkit.Me().Table(tableName)
	now := time.Now().UnixMilli()
	var affected int64
	if revision == 0 {
		var result appkit.RowsWriteResult
		result, err = table.InsertWith(appkit.InsertOptions{
			Columns:    []string{"id", "name", "cols", "row_count", "done_count", "project_json", "revision", "updated_at"},
			Values:     [][]any{{id, p.Name, p.Cols, p.Rows, len(p.Completed), string(data), 1, now}},
			OnConflict: &appkit.OnConflict{Columns: []string{"id"}, Action: "ignore"},
		})
		affected = result.RowsAffected
	} else {
		where := appkit.And(appkit.Eq("id", id), appkit.Eq("revision", revision))
		affected, err = table.Update(map[string]any{
			"name": p.Name, "cols": p.Cols, "row_count": p.Rows, "done_count": len(p.Completed),
			"project_json": string(data), "revision": revision + 1, "updated_at": now,
		}, &where)
	}
	if err != nil {
		c.Error(500, "save_failed")
		return
	}
	if affected == 0 {
		// A lost reply can be retried with the original ID and revision.
		current, saved, err := read(id)
		if err != nil {
			c.Error(500, "read_failed")
			return
		}
		if current != revision+1 || saved != string(data) {
			c.Error(409, "conflict")
			return
		}
	}
	c.JSON(200, map[string]int64{"revision": revision + 1})
}

func remove(c *appkit.Context, id string) {
	revision, err := strconv.ParseInt(c.Query().Get("revision"), 10, 64)
	if err != nil || revision < 1 {
		c.Error(400, "invalid_revision")
		return
	}
	where := appkit.And(appkit.Eq("id", id), appkit.Eq("revision", revision))
	affected, err := appkit.Me().Table(tableName).Delete(&where)
	if err != nil {
		c.Error(500, "delete_failed")
	} else if affected == 0 {
		c.Error(409, "conflict")
	} else {
		c.JSON(200, map[string]bool{"ok": true})
	}
}

func router() appkit.Handler {
	r := appkit.NewRouter()
	r.Get("/projects", list)
	for method, action := range map[string]func(*appkit.Context, string){
		http.MethodGet: get, http.MethodPut: update, http.MethodDelete: remove,
	} {
		r.Handle(method, "/projects/:id", func(c *appkit.Context) {
			id := c.Param("id")
			if !projectID.MatchString(id) {
				c.Error(400, "invalid_id")
				return
			}
			action(c, id)
		})
	}
	return appkit.HandlerFunc(func(c *appkit.Context) {
		if c.User() == nil || c.User().ID <= 0 {
			c.Error(401, "unauthorized")
			return
		}
		r.ServeApp(c)
	})
}

//go:wasmexport handle
func handle() int32 { return appkit.Dispatch(router()) }

func main() {}
