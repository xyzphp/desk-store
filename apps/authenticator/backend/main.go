package main

import (
	"bytes"
	"crypto/aes"
	"crypto/cipher"
	"crypto/hkdf"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/xyzphp/desk-store/sdk/appkit"
)

const entryLimit = 100

type publicEntry struct {
	ID         string `json:"id"`
	Name       string `json:"name"`
	SiteURL    string `json:"siteUrl"`
	Account    string `json:"account"`
	Code       string `json:"code"`
	ValidForMS int64  `json:"validForMs"`
	PeriodMS   int64  `json:"periodMs"`
	OnDesktop  bool   `json:"onDesktop"`
}

type widgetCard struct {
	ID         string `json:"id"`
	Title      string `json:"title"`
	Subtitle   string `json:"subtitle"`
	Detail     string `json:"detail"`
	Value      string `json:"value"`
	ValidForMS int64  `json:"validForMs"`
	PeriodMS   int64  `json:"periodMs"`
}

// vault 是当前账号的口令库：个人数据按行存放（account_mode: rows），目标系统自动限定为调用者自己的行，
// 本模块只经 appkit.Me() 的结构化读写访问，不写 SQL，因此可以运行在 SQLite、MySQL 与 PostgreSQL 上。
type vault struct {
	box cipher.AEAD
	tag [sha256.Size]byte
}

func entriesTable(m *appkit.Mine) *appkit.RowsTable { return m.Table("authenticator_entries") }

func where(c appkit.Cond) *appkit.Cond { return &c }

func cellInt(value any) int64 {
	switch v := value.(type) {
	case int64:
		return v
	case float64:
		return int64(v)
	case bool:
		if v {
			return 1
		}
	}
	return 0
}

func cellBytes(value any) []byte {
	if b, ok := value.([]byte); ok {
		return b
	}
	b, _ := appkit.DecodeBlob(value)
	return b
}

// readSealed 读取一条口令的密文；没有时返回 nil。
func readSealed(m *appkit.Mine, id string) ([]byte, error) {
	res, err := entriesTable(m).Select(appkit.SelectOptions{Columns: []string{"sealed"}, Where: where(appkit.Eq("id", id)), Limit: 1})
	if err != nil || len(res.Rows) == 0 {
		return nil, err
	}
	return cellBytes(res.Rows[0][0]), nil
}

func openVault(c *appkit.Context, initialize bool) *vault {
	if c.User() == nil || c.User().ID <= 0 || c.Entry() != "window" {
		c.Error(http.StatusForbidden, "请从已授权的桌面会话打开应用")
		return nil
	}
	value, configured, err := appkit.Config("vault_key")
	master, decodeErr := hex.DecodeString(strings.TrimSpace(value))
	if err != nil || !configured || decodeErr != nil || len(master) != 32 {
		c.Error(http.StatusServiceUnavailable, "口令库加密配置不可用，请管理员检查系统备份或重新确认安装")
		return nil
	}
	box, tag, err := accountKey(master, c.User().ID)
	if err != nil {
		storageError(c)
		return nil
	}
	v := &vault{box: box, tag: tag}
	keys := appkit.Me().Table("authenticator_key")
	if initialize {
		if _, err := keys.InsertWith(appkit.InsertOptions{
			Columns:    []string{"id", "tag"},
			Values:     [][]any{{1, v.tag[:]}},
			OnConflict: &appkit.OnConflict{Columns: []string{"id"}, Action: "ignore"},
		}); err != nil {
			storageError(c)
			return nil
		}
	}
	res, err := keys.Select(appkit.SelectOptions{Columns: []string{"tag"}, Where: where(appkit.Eq("id", 1)), Limit: 1})
	switch {
	case err != nil:
		storageError(c)
	case len(res.Rows) == 0:
		return v // A fresh account has no data. The first successful import initializes the key check.
	case subtle.ConstantTimeCompare(cellBytes(res.Rows[0][0]), v.tag[:]) != 1:
		c.Error(http.StatusConflict, "口令库加密配置与现有数据不匹配，请管理员恢复原系统密钥和应用配置")
	default:
		return v
	}
	return nil
}

func accountKey(master []byte, userID int64) (cipher.AEAD, [sha256.Size]byte, error) {
	info := strconv.FormatInt(userID, 10)
	key, err := hkdf.Key(sha256.New, master, []byte("authenticator-entry-v1"), info, 32)
	if err != nil {
		return nil, [sha256.Size]byte{}, err
	}
	tag, err := hkdf.Key(sha256.New, master, []byte("authenticator-key-check-v1"), info, sha256.Size)
	if err != nil {
		return nil, [sha256.Size]byte{}, err
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, [sha256.Size]byte{}, err
	}
	box, err := cipher.NewGCMWithRandomNonce(block)
	return box, [sha256.Size]byte(tag), err
}

func storageError(c *appkit.Context) {
	c.Error(http.StatusInternalServerError, "无法访问个人口令库，请稍后重试")
}

func readJSON(c *appkit.Context, dst any) bool {
	body, err := c.Body()
	if err == nil && len(body) <= 8192 && utf8.Valid(body) {
		dec := json.NewDecoder(bytes.NewReader(body))
		dec.DisallowUnknownFields()
		if dec.Decode(dst) == nil && dec.Decode(new(any)) == io.EOF {
			return true
		}
	}
	c.Error(http.StatusBadRequest, "请求格式无效")
	return false
}

func validID(id string) bool {
	decoded, err := hex.DecodeString(id)
	return err == nil && len(decoded) == 16 && id == strings.ToLower(id)
}

func listEntries(c *appkit.Context) {
	v := openVault(c, false)
	if v == nil {
		return
	}
	opts := appkit.SelectOptions{
		Columns: []string{"id", "sealed", "on_desktop"},
		Order:   []appkit.Order{{Column: "created_at"}, {Column: "id"}},
		Limit:   entryLimit,
	}
	compact := c.Path() == "/widget"
	if compact {
		opts.Where = where(appkit.Eq("on_desktop", 1))
	}
	res, err := entriesTable(appkit.Me()).Select(opts)
	if err != nil {
		storageError(c)
		return
	}
	entries := []publicEntry{}
	now := time.Now()
	for _, cells := range res.Rows {
		var row publicEntry
		id, _ := cells[0].(string)
		row.ID, row.OnDesktop = id, cellInt(cells[2]) != 0
		sealed := cellBytes(cells[1])
		raw, err := v.box.Open(nil, nil, sealed, []byte(row.ID))
		var entry enrollment
		if err != nil || json.Unmarshal(raw, &entry) != nil {
			storageError(c)
			return
		}
		row.Name = entry.Name
		row.SiteURL = entry.SiteURL
		row.Account = entry.Account
		row.PeriodMS = int64(entry.Period) * 1000
		row.Code, row.ValidForMS = entry.codeAt(now)
		entries = append(entries, row)
	}
	c.SetHeader("cache-control", "no-store")
	response := map[string]any{"entries": entries}
	if compact {
		cards := make([]widgetCard, 0, len(entries))
		for _, entry := range entries {
			title, account := entry.Name, entry.Account
			if before, after, ok := strings.Cut(title, ":"); ok && account == "" && strings.TrimSpace(before) != "" {
				title, account = strings.TrimSpace(before), strings.TrimSpace(after)
			}
			cards = append(cards, widgetCard{
				ID: entry.ID, Title: title, Subtitle: account, Detail: entry.SiteURL,
				Value: entry.Code, ValidForMS: entry.ValidForMS, PeriodMS: entry.PeriodMS,
			})
		}
		response["cards"] = cards
	}
	c.JSON(http.StatusOK, response)
}

func addEntry(c *appkit.Context) {
	var input struct {
		ID      string `json:"id"`
		Name    string `json:"name"`
		Source  string `json:"source"`
		SiteURL string `json:"siteUrl"`
		Account string `json:"account"`
	}
	if !readJSON(c, &input) {
		return
	}
	if !validID(input.ID) || len(input.Source) > 4096 {
		c.Error(http.StatusBadRequest, "口令编号或导入内容无效")
		return
	}
	entry, err := parseEnrollment(input.Name, input.Source)
	if err == nil {
		entry.SiteURL, entry.Account, err = normalizeDetails(input.SiteURL, input.Account)
	}
	if err != nil {
		c.Error(http.StatusBadRequest, err.Error())
		return
	}
	v := openVault(c, true)
	if v == nil {
		return
	}
	raw, err := json.Marshal(entry)
	if err != nil {
		storageError(c)
		return
	}
	sealed := v.box.Seal(nil, nil, raw, []byte(input.ID))
	status, err := insertEntry(v, input.ID, sealed, raw)
	switch {
	case err != nil:
		storageError(c)
	case status != 0:
		message := "口令编号已存在"
		if status == http.StatusInsufficientStorage {
			status, message = http.StatusConflict, "最多可保存 100 条动态口令"
		}
		c.Error(status, message)
	default:
		c.NoContent()
	}
}

// insertEntry 在事务中核对数量上限后写入；同一编号重复导入相同内容视为成功。
// 返回 0 表示成功，507 表示达到上限，409 表示编号已被不同内容占用。
func insertEntry(v *vault, id string, sealed, raw []byte) (int, error) {
	tx, err := appkit.Me().Begin()
	if err != nil {
		return 0, err
	}
	committed := false
	defer func() {
		if !committed {
			_ = tx.Rollback()
		}
	}()
	existing, err := readSealed(&tx.Mine, id)
	if err != nil {
		return 0, err
	}
	if existing != nil {
		prior, err := v.box.Open(nil, nil, existing, []byte(id))
		if err != nil || !bytes.Equal(prior, raw) {
			return http.StatusConflict, nil
		}
		return 0, nil
	}
	counted, err := entriesTable(&tx.Mine).Aggregate(appkit.AggregateOptions{Aggregates: []appkit.Agg{{Fn: "count", As: "n"}}})
	if err != nil {
		return 0, err
	}
	if len(counted.Rows) == 1 && cellInt(counted.Rows[0][0]) >= entryLimit {
		return http.StatusInsufficientStorage, nil
	}
	result, err := entriesTable(&tx.Mine).InsertWith(appkit.InsertOptions{
		Columns:    []string{"id", "sealed", "created_at"},
		Values:     [][]any{{id, sealed, time.Now().UnixMilli()}},
		OnConflict: &appkit.OnConflict{Columns: []string{"id"}, Action: "ignore"},
	})
	if err != nil {
		return 0, err
	}
	if result.RowsAffected == 0 {
		return http.StatusConflict, nil
	}
	if err := tx.Commit(); err != nil {
		return 0, err
	}
	committed = true
	return 0, nil
}

func changeEntry(c *appkit.Context) {
	id := c.Param("id")
	if !validID(id) {
		c.Error(http.StatusNotFound, "口令不存在")
		return
	}
	v := openVault(c, false)
	if v == nil {
		return
	}
	table := entriesTable(appkit.Me())
	var count int64
	var err error
	if c.Method() == http.MethodDelete {
		count, err = table.Delete(where(appkit.Eq("id", id)))
	} else {
		var input struct {
			OnDesktop *bool   `json:"onDesktop"`
			Name      *string `json:"name"`
			SiteURL   *string `json:"siteUrl"`
			Account   *string `json:"account"`
		}
		if !readJSON(c, &input) {
			return
		}
		if input.OnDesktop == nil && input.Name == nil && input.SiteURL == nil && input.Account == nil {
			c.Error(http.StatusBadRequest, "请提供口令信息或桌面卡片开关")
			return
		}
		if input.Name == nil && input.SiteURL == nil && input.Account == nil {
			count, err = table.Update(map[string]any{"on_desktop": *input.OnDesktop}, where(appkit.Eq("id", id)))
		} else {
			if input.Name != nil && !validEnrollmentName(strings.TrimSpace(*input.Name)) {
				c.Error(http.StatusBadRequest, "口令名称最多 100 字，且不能包含控制字符")
				return
			}
			var previous []byte
			previous, err = readSealed(appkit.Me(), id)
			if err != nil {
				storageError(c)
				return
			}
			if previous == nil {
				c.Error(http.StatusNotFound, "口令不存在")
				return
			}
			var raw []byte
			raw, err = v.box.Open(nil, nil, previous, []byte(id))
			var entry enrollment
			if err != nil || json.Unmarshal(raw, &entry) != nil {
				storageError(c)
				return
			}
			if input.Name != nil {
				entry.Name = strings.TrimSpace(*input.Name)
			}
			if input.SiteURL != nil {
				entry.SiteURL = *input.SiteURL
			}
			if input.Account != nil {
				entry.Account = *input.Account
			}
			entry.SiteURL, entry.Account, err = normalizeDetails(entry.SiteURL, entry.Account)
			if err != nil {
				c.Error(http.StatusBadRequest, err.Error())
				return
			}
			raw, err = json.Marshal(entry)
			if err != nil {
				storageError(c)
				return
			}
			sealed := v.box.Seal(nil, nil, raw, []byte(id))
			set := map[string]any{"sealed": sealed}
			if input.OnDesktop != nil {
				set["on_desktop"] = *input.OnDesktop
			}
			// 以原密文为条件更新，期间被其他请求修改或删除时不覆盖。
			count, err = table.Update(set, where(appkit.And(appkit.Eq("id", id), appkit.Eq("sealed", previous))))
			if err == nil && count == 0 {
				c.Error(http.StatusConflict, "口令已被修改或删除，请刷新后重试")
				return
			}
		}
	}
	if err != nil {
		storageError(c)
		return
	}
	if count == 0 {
		c.Error(http.StatusNotFound, "口令不存在")
		return
	}
	c.NoContent()
}

func buildRouter() *appkit.Router {
	r := appkit.NewRouter()
	r.Get("/entries", listEntries)
	r.Get("/widget", listEntries)
	r.Post("/entries", addEntry)
	r.Patch("/entries/:id", changeEntry)
	r.Delete("/entries/:id", changeEntry)
	return r
}

//go:wasmexport handle
func handle() int32 {
	return appkit.Dispatch(buildRouter())
}

func main() {}
