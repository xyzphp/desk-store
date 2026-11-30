package main

import (
	"bytes"
	"crypto/aes"
	"crypto/cipher"
	"crypto/hkdf"
	"crypto/sha256"
	"crypto/subtle"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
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

type vault struct {
	db  *sql.DB
	box cipher.AEAD
	tag [sha256.Size]byte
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
	v := &vault{db: appkit.OpenDB("account"), box: box, tag: tag}
	if initialize {
		if _, err := v.db.Exec(`INSERT OR IGNORE INTO authenticator_key (id, tag) VALUES (1, ?)`, v.tag[:]); err != nil {
			v.db.Close()
			storageError(c)
			return nil
		}
	}
	var saved []byte
	err = v.db.QueryRow(`SELECT tag FROM authenticator_key WHERE id = 1`).Scan(&saved)
	switch {
	case errors.Is(err, sql.ErrNoRows):
		return v // A fresh account has no data. The first successful import initializes the key check.
	case err != nil:
		storageError(c)
	case subtle.ConstantTimeCompare(saved, v.tag[:]) != 1:
		c.Error(http.StatusConflict, "口令库加密配置与现有数据不匹配，请管理员恢复原系统密钥和应用配置")
	default:
		return v
	}
	v.db.Close()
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
	defer v.db.Close()
	query := `SELECT id, sealed, on_desktop FROM authenticator_entries`
	compact := c.Path() == "/widget"
	if compact {
		query += ` WHERE on_desktop = 1`
	}
	rows, err := v.db.Query(query + ` ORDER BY created_at, id LIMIT 100`)
	if err != nil {
		storageError(c)
		return
	}
	defer rows.Close()
	entries := []publicEntry{}
	now := time.Now()
	for rows.Next() {
		var row publicEntry
		var sealed []byte
		if err := rows.Scan(&row.ID, &sealed, &row.OnDesktop); err != nil {
			storageError(c)
			return
		}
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
	if err := rows.Err(); err != nil {
		storageError(c)
		return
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
	defer v.db.Close()
	raw, err := json.Marshal(entry)
	if err != nil {
		storageError(c)
		return
	}
	sealed := v.box.Seal(nil, nil, raw, []byte(input.ID))
	result, err := v.db.Exec(`
		INSERT OR IGNORE INTO authenticator_entries (id, sealed, created_at)
		SELECT ?, ?, ? WHERE (SELECT COUNT(*) FROM authenticator_entries) < ?`,
		input.ID, sealed, time.Now().UnixMilli(), entryLimit)
	if err != nil {
		storageError(c)
		return
	}
	count, err := result.RowsAffected()
	if err != nil {
		storageError(c)
		return
	}
	if count == 0 {
		var existing []byte
		err := v.db.QueryRow(`SELECT sealed FROM authenticator_entries WHERE id = ?`, input.ID).Scan(&existing)
		if errors.Is(err, sql.ErrNoRows) {
			c.Error(http.StatusConflict, "最多可保存 100 条动态口令")
			return
		}
		if err != nil {
			storageError(c)
			return
		}
		prior, err := v.box.Open(nil, nil, existing, []byte(input.ID))
		if err != nil || !bytes.Equal(prior, raw) {
			c.Error(http.StatusConflict, "口令编号已存在")
			return
		}
	}
	c.NoContent()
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
	defer v.db.Close()
	var result sql.Result
	var err error
	if c.Method() == http.MethodDelete {
		result, err = v.db.Exec(`DELETE FROM authenticator_entries WHERE id = ?`, id)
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
			result, err = v.db.Exec(`UPDATE authenticator_entries SET on_desktop = ? WHERE id = ?`, *input.OnDesktop, id)
		} else {
			if input.Name != nil && !validEnrollmentName(strings.TrimSpace(*input.Name)) {
				c.Error(http.StatusBadRequest, "口令名称最多 100 字，且不能包含控制字符")
				return
			}
			var previous []byte
			err = v.db.QueryRow(`SELECT sealed FROM authenticator_entries WHERE id = ?`, id).Scan(&previous)
			if errors.Is(err, sql.ErrNoRows) {
				c.Error(http.StatusNotFound, "口令不存在")
				return
			}
			if err != nil {
				storageError(c)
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
			var desktop any
			if input.OnDesktop != nil {
				desktop = *input.OnDesktop
			}
			result, err = v.db.Exec(`UPDATE authenticator_entries SET sealed = ?, on_desktop = COALESCE(?, on_desktop)
				WHERE id = ? AND sealed = ?`, sealed, desktop, id, previous)
			if err == nil {
				count, countErr := result.RowsAffected()
				if countErr == nil && count == 0 {
					c.Error(http.StatusConflict, "口令已被修改或删除，请刷新后重试")
					return
				}
			}
		}
	}
	if err != nil {
		storageError(c)
		return
	}
	count, err := result.RowsAffected()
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
