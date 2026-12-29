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
	"unicode"
	"unicode/utf8"

	"github.com/xyzphp/desk-store/sdk/appkit"
)

const (
	tableName = "mortgage_plans"
	pageSize  = 30
)

var (
	planID  = regexp.MustCompile(`^[a-f0-9]{32}$`)
	amount  = regexp.MustCompile(`^[0-9]{1,8}(\.[0-9]{1,6})?$`)
	percent = regexp.MustCompile(`^[0-9]{1,3}(\.[0-9]{1,8})?$`)
	// The oldest plan stays the default until the owner explicitly chooses another.
	planOrder = []appkit.Order{{Column: "featured_at", Desc: true}, {Column: "created_at"}, {Column: "id"}}
)

type terms struct {
	Amount string `json:"loanAmount"`
	Years  string `json:"loanYears"`
	Rate   string `json:"annualRate"`
	Method string `json:"repaymentType"`
	Start  string `json:"startDate"`
}

type prepayment struct {
	Principal float64 `json:"principal"`
	Interest  float64 `json:"interest"`
	Date      string  `json:"date"`
}

type plan struct {
	Name        string                  `json:"name"`
	Terms       terms                   `json:"basicInfo"`
	Rates       map[string]float64      `json:"customRates"`
	Prepayments map[string][]prepayment `json:"prepaymentData"`
}

func validDate(text string) bool {
	d, err := time.Parse(time.DateOnly, text)
	return err == nil && d.Year() >= 1000 && d.Year() <= 9999
}

func period(text string, limit int) bool {
	n, err := strconv.Atoi(text)
	return err == nil && n >= 1 && n <= limit && text == strconv.Itoa(n)
}

func (p *plan) valid() bool {
	p.Name = strings.TrimSpace(p.Name)
	if p.Name == "" || utf8.RuneCountInString(p.Name) > 50 || strings.IndexFunc(p.Name, unicode.IsControl) >= 0 {
		return false
	}
	b := p.Terms
	if !amount.MatchString(b.Amount) || !percent.MatchString(b.Rate) || !period(b.Years, 30) ||
		!validDate(b.Start) || b.Start[:4] > "9969" ||
		(b.Method != "equalPrincipal" && b.Method != "equalPrincipalInterest") {
		return false
	}
	principal, _ := strconv.ParseFloat(b.Amount, 64)
	rate, _ := strconv.ParseFloat(b.Rate, 64)
	years, _ := strconv.Atoi(b.Years)
	if principal <= 0 || principal > 10000000 || rate > 100 || p.Rates == nil || p.Prepayments == nil {
		return false
	}
	// Older exports write a changed rate through month 360, even for shorter loans.
	for key, value := range p.Rates {
		if !period(key, 360) || value < 0 || value > 100 {
			return false
		}
	}
	count := 0
	total := 0.0
	for key, entries := range p.Prepayments {
		count += len(entries)
		if !period(key, years*12) || len(entries) == 0 || count > 360 {
			return false
		}
		for _, item := range entries {
			if item.Principal < 0 || item.Interest < 0 || item.Interest > 1e11 ||
				(item.Date != "" && !validDate(item.Date)) {
				return false
			}
			total += item.Principal
		}
	}
	return total <= principal*10000+0.005
}

func list(c *appkit.Context) {
	offset := 0
	if text := c.Query().Get("offset"); text != "" {
		var err error
		offset, err = strconv.Atoi(text)
		if err != nil || offset < 0 || offset > 100000 {
			c.Error(400, "invalid_offset")
			return
		}
	}
	res, err := appkit.Me().Table(tableName).Select(appkit.SelectOptions{
		Columns: []string{"id", "name", "revision"}, Order: planOrder, Limit: pageSize + 1, Offset: offset,
	})
	if err != nil {
		c.Error(500, "read_failed")
		return
	}
	items := make([]map[string]any, 0, pageSize)
	for _, row := range res.Rows[:min(len(res.Rows), pageSize)] {
		items = append(items, map[string]any{"id": row[0], "name": row[1], "revision": row[2]})
	}
	c.JSON(200, map[string]any{"items": items, "more": len(res.Rows) > pageSize})
}

type document struct {
	ID       string          `json:"id"`
	Revision int64           `json:"revision"`
	Plan     json.RawMessage `json:"plan"`
}

func read(id string) (*document, error) {
	query := appkit.SelectOptions{Columns: []string{"id", "revision", "plan_json"}, Limit: 1, Order: planOrder}
	if id != "" {
		where := appkit.Eq("id", id)
		query.Where = &where
	}
	res, err := appkit.Me().Table(tableName).Select(query)
	if err != nil || len(res.Rows) == 0 {
		return nil, err
	}
	row := res.Rows[0]
	key, idOK := row[0].(string)
	rev, revOK := row[1].(int64)
	data, dataOK := row[2].(string)
	if !idOK || !revOK || !dataOK || !json.Valid([]byte(data)) {
		return nil, errors.New("invalid saved plan")
	}
	return &document{key, rev, json.RawMessage(data)}, nil
}

func get(c *appkit.Context, id string) {
	doc, err := read(id)
	if err != nil {
		c.Error(500, "read_failed")
	} else if doc == nil && id != "" {
		c.Error(404, "not_found")
	} else {
		c.JSON(200, map[string]any{"document": doc})
	}
}

func save(c *appkit.Context, id string) {
	var input struct {
		Revision *int64 `json:"revision"`
		Plan     plan   `json:"plan"`
	}
	body, err := c.Body()
	if err != nil || len(body) > 64<<10 {
		c.Error(413, "invalid_size")
		return
	}
	decoder := json.NewDecoder(bytes.NewReader(body))
	decoder.DisallowUnknownFields()
	if decoder.Decode(&input) != nil || decoder.Decode(new(any)) != io.EOF ||
		input.Revision == nil || *input.Revision < 0 || *input.Revision >= 1<<53-1 || !input.Plan.valid() {
		c.Error(400, "invalid_plan")
		return
	}
	data, err := json.Marshal(input.Plan)
	if err != nil {
		c.Error(400, "invalid_plan")
		return
	}
	revision := *input.Revision
	table := appkit.Me().Table(tableName)
	var affected int64
	if revision == 0 {
		var result appkit.RowsWriteResult
		result, err = table.InsertWith(appkit.InsertOptions{
			Columns:    []string{"id", "name", "plan_json", "revision", "created_at", "featured_at"},
			Values:     [][]any{{id, input.Plan.Name, string(data), 1, time.Now().UnixMicro(), 0}},
			OnConflict: &appkit.OnConflict{Columns: []string{"id"}, Action: "ignore"},
		})
		affected = result.RowsAffected
	} else {
		where := appkit.And(appkit.Eq("id", id), appkit.Eq("revision", revision))
		affected, err = table.Update(map[string]any{
			"name": input.Plan.Name, "plan_json": string(data), "revision": revision + 1,
		}, &where)
	}
	if err != nil {
		c.Error(500, "save_failed")
		return
	}
	if affected == 0 {
		// Retry after a lost response only if the same document was already committed.
		saved, err := read(id)
		if err != nil {
			c.Error(500, "read_failed")
			return
		}
		if saved == nil || saved.Revision != revision+1 || !bytes.Equal(saved.Plan, data) {
			c.Error(409, "conflict")
			return
		}
	}
	c.JSON(200, map[string]int64{"revision": revision + 1})
}

func change(c *appkit.Context, id string) {
	revision, err := strconv.ParseInt(c.Query().Get("revision"), 10, 64)
	if err != nil || revision < 1 {
		c.Error(400, "invalid_revision")
		return
	}
	where := appkit.And(appkit.Eq("id", id), appkit.Eq("revision", revision))
	table := appkit.Me().Table(tableName)
	var affected int64
	if c.Method() == http.MethodDelete {
		affected, err = table.Delete(&where)
	} else {
		affected, err = table.Update(map[string]any{"featured_at": time.Now().UnixMicro()}, &where)
	}
	if err != nil {
		c.Error(500, "write_failed")
	} else if affected == 0 {
		c.Error(409, "conflict")
	} else {
		c.JSON(200, map[string]bool{"ok": true})
	}
}

func router() appkit.Handler {
	r := appkit.NewRouter()
	r.Get("/plans", list)
	r.Get("/featured", func(c *appkit.Context) { get(c, "") })
	for method, handler := range map[string]func(*appkit.Context, string){
		http.MethodGet: get, http.MethodPut: save, http.MethodDelete: change, http.MethodPost: change,
	} {
		r.Handle(method, "/plans/:id", func(c *appkit.Context) {
			id := c.Param("id")
			if !planID.MatchString(id) {
				c.Error(400, "invalid_id")
				return
			}
			handler(c, id)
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
