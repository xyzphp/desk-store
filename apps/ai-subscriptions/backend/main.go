package main

import (
	"bytes"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"maps"
	"math"
	"net/http"
	"slices"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/xyzphp/desk-store/sdk/appkit"
	"github.com/xyzphp/desk-store/sdk/appkit/schedules"
)

const (
	subscriptionsTable = "ai_subscriptions"
	settingsTable      = "ai_billing_settings"
	maxSubscriptions   = 200
	maxBodyBytes       = 64 << 10
	maxAmountValue     = 100000000.0
	defaultRemindDays  = 7
)

type currencyDef struct {
	Code       string
	RateX10000 int64
}

var supportedCurrencies = []currencyDef{
	{Code: "CNY", RateX10000: 10000},
	{Code: "USD", RateX10000: 72500},
	{Code: "EUR", RateX10000: 78500},
	{Code: "GBP", RateX10000: 92000},
	{Code: "HKD", RateX10000: 9300},
	{Code: "JPY", RateX10000: 480},
	{Code: "TWD", RateX10000: 2250},
	{Code: "KRW", RateX10000: 52},
	{Code: "SGD", RateX10000: 54000},
	{Code: "CAD", RateX10000: 51500},
	{Code: "AUD", RateX10000: 46500},
}

var categoryOrder = []string{
	"ai_chat",
	"ai_coding",
	"ai_media",
	"ai_api",
	"ai_search",
	"ai_other",
}

var validCategories = map[string]bool{
	"ai_chat":   true,
	"ai_coding": true,
	"ai_media":  true,
	"ai_api":    true,
	"ai_search": true,
	"ai_other":  true,
}

var validCycles = map[string]int{
	"monthly":    1,
	"quarterly":  3,
	"semiannual": 6,
	"yearly":     12,
}

var validStatuses = map[string]bool{
	"active":   true,
	"trial":    true,
	"paused":   true,
	"canceled": true,
}

type subscriptionRecord struct {
	ID            string
	Name          string
	Provider      string
	Category      string
	Cycle         string
	AmountMinor   int64
	Currency      string
	StartDate     string
	EndDate       string
	Status        string
	AutoRenew     bool
	PaymentMethod string
	Note          string
	SortOrder     int64
	Revision      int64
	CreatedAt     int64
	UpdatedAt     int64
}

type subscriptionView struct {
	ID              string  `json:"id"`
	Name            string  `json:"name"`
	Provider        string  `json:"provider"`
	Category        string  `json:"category"`
	Cycle           string  `json:"cycle"`
	AmountMinor     int64   `json:"amountMinor"`
	Amount          float64 `json:"amount"`
	Currency        string  `json:"currency"`
	RateToCny       float64 `json:"rateToCny"`
	CnyAmountMinor  int64   `json:"cnyAmountMinor"`
	CnyAmount       float64 `json:"cnyAmount"`
	MonthlyCnyMinor int64   `json:"monthlyCnyMinor"`
	MonthlyCny      float64 `json:"monthlyCny"`
	YearlyCnyMinor  int64   `json:"yearlyCnyMinor"`
	YearlyCny       float64 `json:"yearlyCny"`
	StartDate       string  `json:"startDate"`
	EndDate         string  `json:"endDate"`
	DaysRemaining   int     `json:"daysRemaining"`
	ExpiringSoon    bool    `json:"expiringSoon"`
	Expired         bool    `json:"expired"`
	Status          string  `json:"status"`
	AutoRenew       bool    `json:"autoRenew"`
	PaymentMethod   string  `json:"paymentMethod"`
	Note            string  `json:"note"`
	SortOrder       int64   `json:"sortOrder"`
	Revision        int64   `json:"revision"`
	CreatedAt       int64   `json:"createdAt"`
	UpdatedAt       int64   `json:"updatedAt"`
}

type settingsRecord struct {
	MonthlyBudgetMinor int64
	RemindDays         int
	RatesX10000        map[string]int64
	Revision           int64
	UpdatedAt          int64
}

type settingsView struct {
	MonthlyBudgetMinor int64              `json:"monthlyBudgetMinor"`
	MonthlyBudget      float64            `json:"monthlyBudget"`
	RemindDays         int                `json:"remindDays"`
	Rates              map[string]float64 `json:"rates"`
	Revision           int64              `json:"revision"`
	UpdatedAt          int64              `json:"updatedAt"`
}

type categorySummary struct {
	Category        string  `json:"category"`
	Count           int     `json:"count"`
	MonthlyCnyMinor int64   `json:"monthlyCnyMinor"`
	MonthlyCny      float64 `json:"monthlyCny"`
	YearlyCnyMinor  int64   `json:"yearlyCnyMinor"`
	YearlyCny       float64 `json:"yearlyCny"`
	SharePercent    float64 `json:"sharePercent"`
}

type currencySummary struct {
	Currency           string  `json:"currency"`
	Count              int     `json:"count"`
	OriginalTotalMinor int64   `json:"originalTotalMinor"`
	OriginalTotal      float64 `json:"originalTotal"`
	CnyTotalMinor      int64   `json:"cnyTotalMinor"`
	CnyTotal           float64 `json:"cnyTotal"`
	MonthlyCnyMinor    int64   `json:"monthlyCnyMinor"`
	MonthlyCny         float64 `json:"monthlyCny"`
	RateToCny          float64 `json:"rateToCny"`
}

type billingSummary struct {
	Today                string             `json:"today"`
	TotalCount           int                `json:"totalCount"`
	ActiveCount          int                `json:"activeCount"`
	TrialCount           int                `json:"trialCount"`
	PausedCount          int                `json:"pausedCount"`
	CanceledCount        int                `json:"canceledCount"`
	ExpiringSoonCount    int                `json:"expiringSoonCount"`
	ExpiredCount         int                `json:"expiredCount"`
	MonthlyCnyMinor      int64              `json:"monthlyCnyMinor"`
	MonthlyCny           float64            `json:"monthlyCny"`
	DueThisMonthCount    int                `json:"dueThisMonthCount"`
	DueThisMonthCnyMinor int64              `json:"dueThisMonthCnyMinor"`
	DueThisMonthCny      float64            `json:"dueThisMonthCny"`
	YearlyCnyMinor       int64              `json:"yearlyCnyMinor"`
	YearlyCny            float64            `json:"yearlyCny"`
	MonthlyBudgetMinor   int64              `json:"monthlyBudgetMinor"`
	MonthlyBudget        float64            `json:"monthlyBudget"`
	BudgetUsagePercent   float64            `json:"budgetUsagePercent"`
	OverBudget           bool               `json:"overBudget"`
	RemindDays           int                `json:"remindDays"`
	ByCategory           []categorySummary  `json:"byCategory"`
	ByCurrency           []currencySummary  `json:"byCurrency"`
	Upcoming             []subscriptionView `json:"upcoming"`
}

type overviewPayload struct {
	OK            bool               `json:"ok"`
	Today         string             `json:"today"`
	Summary       billingSummary     `json:"summary"`
	Settings      settingsView       `json:"settings"`
	DefaultRates  map[string]float64 `json:"defaultRates"`
	Subscriptions []subscriptionView `json:"subscriptions"`
}

type subscriptionInput struct {
	Name          *string  `json:"name"`
	Provider      *string  `json:"provider"`
	Category      *string  `json:"category"`
	Cycle         *string  `json:"cycle"`
	Amount        *float64 `json:"amount"`
	Currency      *string  `json:"currency"`
	StartDate     *string  `json:"startDate"`
	EndDate       *string  `json:"endDate"`
	Status        *string  `json:"status"`
	AutoRenew     *bool    `json:"autoRenew"`
	PaymentMethod *string  `json:"paymentMethod"`
	Note          *string  `json:"note"`
	SortOrder     *int64   `json:"sortOrder"`
	Revision      *int64   `json:"revision"`
}

type settingsInput struct {
	MonthlyBudget *float64           `json:"monthlyBudget"`
	RemindDays    *int               `json:"remindDays"`
	Rates         map[string]float64 `json:"rates"`
	ResetRates    bool               `json:"resetRates"`
	Revision      *int64             `json:"revision"`
}

var (
	errNotFound = errors.New("not found")
	errConflict = errors.New("revision conflict")
	errInvalid  = errors.New("invalid input")
	errLimit    = errors.New("limit exceeded")
)

func buildRouter() *appkit.Router {
	r := appkit.NewRouter()
	r.Get("/overview", handleOverview)
	r.Get("/summary", handleSummary)
	r.Get("/subscriptions", handleListSubscriptions)
	r.Post("/subscriptions", handleCreateSubscription)
	r.Put("/subscriptions/:id", handleUpdateSubscription)
	r.Delete("/subscriptions/:id", handleDeleteSubscription)
	r.Post("/subscriptions/:id/renew", handleRenewSubscription)
	r.Put("/settings", handleUpdateSettings)
	r.HandleSchedule("/jobs/check-due", handleCheckDue)
	registerTools(r)
	r.NotFound(func(c *appkit.Context) {
		c.Error(http.StatusNotFound, "接口不存在")
	})
	return r
}

func requireUser(c *appkit.Context) bool {
	if c.User() == nil || c.User().ID <= 0 {
		c.Error(http.StatusUnauthorized, "请先登录")
		return false
	}
	return true
}

func decodeJSON(c *appkit.Context, dst any, allowEmpty bool) bool {
	raw, err := c.Body()
	if err != nil || len(raw) > maxBodyBytes || !utf8.Valid(raw) {
		c.Error(http.StatusBadRequest, "请求数据无效")
		return false
	}
	trimmed := bytes.TrimSpace(raw)
	if len(trimmed) == 0 {
		if allowEmpty {
			return true
		}
		c.Error(http.StatusBadRequest, "请求体不能为空")
		return false
	}
	dec := json.NewDecoder(bytes.NewReader(trimmed))
	dec.DisallowUnknownFields()
	if err := dec.Decode(dst); err != nil {
		c.Error(http.StatusBadRequest, "请求格式无效")
		return false
	}
	if err := dec.Decode(new(any)); err != io.EOF {
		c.Error(http.StatusBadRequest, "请求格式无效")
		return false
	}
	return true
}

func nowUTC() time.Time { return time.Now().UTC() }

func resolveToday(requested string) time.Time {
	server := nowUTC()
	serverDate := time.Date(server.Year(), server.Month(), server.Day(), 0, 0, 0, 0, time.UTC)
	if t, ok := parseDate(strings.TrimSpace(requested)); ok {
		diff := t.Sub(serverDate)
		if diff >= -48*time.Hour && diff <= 48*time.Hour {
			return t
		}
	}
	// 默认按 UTC+8 对齐中文用户的自然日，若客户端传了合法本地日期则优先用客户端日期。
	cn := server.Add(8 * time.Hour)
	return time.Date(cn.Year(), cn.Month(), cn.Day(), 0, 0, 0, 0, time.UTC)
}

func parseDate(value string) (time.Time, bool) {
	if len(value) != 10 {
		return time.Time{}, false
	}
	t, err := time.Parse("2006-01-02", value)
	if err != nil || t.Format("2006-01-02") != value {
		return time.Time{}, false
	}
	return time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, time.UTC), true
}

func addCycleMonths(start time.Time, months int) time.Time {
	year, month, day := start.Date()
	total := (year*12 + int(month) - 1) + months
	targetYear := total / 12
	targetMonth := time.Month(total%12 + 1)
	lastDay := time.Date(targetYear, targetMonth+1, 0, 0, 0, 0, 0, time.UTC).Day()
	if day > lastDay {
		day = lastDay
	}
	return time.Date(targetYear, targetMonth, day, 0, 0, 0, 0, time.UTC)
}

func daysBetween(from, to time.Time) int {
	return int(to.Sub(from) / (24 * time.Hour))
}

func defaultRatesMapX10000() map[string]int64 {
	m := make(map[string]int64, len(supportedCurrencies))
	for _, def := range supportedCurrencies {
		m[def.Code] = def.RateX10000
	}
	return m
}

func defaultRatesFloat() map[string]float64 {
	m := make(map[string]float64, len(supportedCurrencies))
	for _, def := range supportedCurrencies {
		m[def.Code] = float64(def.RateX10000) / 10000.0
	}
	return m
}

func isSupportedCurrency(code string) bool {
	for _, def := range supportedCurrencies {
		if def.Code == code {
			return true
		}
	}
	return false
}

func minorToFloat(minor int64) float64 {
	return math.Round(float64(minor)) / 100.0
}

func floatToMinor(v float64) (int64, bool) {
	if math.IsNaN(v) || math.IsInf(v, 0) || v < 0 || v > maxAmountValue {
		return 0, false
	}
	return int64(math.Round(v * 100)), true
}

func convertToCnyMinor(amountMinor, rateX10000 int64) int64 {
	if amountMinor <= 0 || rateX10000 <= 0 {
		return 0
	}
	return (amountMinor*rateX10000 + 5000) / 10000
}

func monthlyFromCnyMinor(cnyMinor int64, cycle string) int64 {
	months := int64(validCycles[cycle])
	if months <= 0 {
		months = 1
	}
	return (cnyMinor + months/2) / months
}

func yearlyFromCnyMinor(cnyMinor int64, cycle string) int64 {
	months := int64(validCycles[cycle])
	if months <= 0 {
		months = 1
	}
	return cnyMinor * (12 / months)
}

func newID() string {
	var buf [8]byte
	if _, err := rand.Read(buf[:]); err != nil {
		return "sub_" + strconv.FormatInt(time.Now().UnixNano(), 16)
	}
	return "sub_" + hex.EncodeToString(buf[:])
}

func validID(id string) bool {
	if len(id) < 3 || len(id) > 64 {
		return false
	}
	for i := 0; i < len(id); i++ {
		ch := id[i]
		if !((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || (ch >= '0' && ch <= '9') || ch == '_' || ch == '-') {
			return false
		}
	}
	return true
}

func where(c appkit.Cond) *appkit.Cond { return &c }

func cellInt(value any) int64 {
	switch v := value.(type) {
	case int64:
		return v
	case int:
		return int64(v)
	case float64:
		return int64(v)
	case json.Number:
		if n, err := v.Int64(); err == nil {
			return n
		}
		if f, err := v.Float64(); err == nil {
			return int64(f)
		}
	case bool:
		if v {
			return 1
		}
	case string:
		if n, err := strconv.ParseInt(v, 10, 64); err == nil {
			return n
		}
	}
	return 0
}

func cellStr(value any) string {
	switch v := value.(type) {
	case string:
		return v
	case []byte:
		return string(v)
	case json.Number:
		return v.String()
	}
	return ""
}

func loadSettings() (settingsRecord, error) {
	rec := settingsRecord{
		MonthlyBudgetMinor: 0,
		RemindDays:         defaultRemindDays,
		RatesX10000:        defaultRatesMapX10000(),
		Revision:           0,
		UpdatedAt:          0,
	}
	res, err := appkit.Me().Table(settingsTable).Select(appkit.SelectOptions{
		Columns: []string{"monthly_budget_minor", "remind_days", "rates_json", "revision", "updated_at"},
		Where:   where(appkit.Eq("id", 1)),
		Limit:   1,
	})
	if err != nil {
		return rec, err
	}
	if len(res.Rows) == 0 {
		return rec, nil
	}
	row := res.Rows[0]
	rec.MonthlyBudgetMinor = max(cellInt(row[0]), 0)
	rd := int(cellInt(row[1]))
	if rd >= 0 && rd <= 90 {
		rec.RemindDays = rd
	}
	rawRates := cellStr(row[2])
	if rawRates != "" {
		var saved map[string]int64
		if err := json.Unmarshal([]byte(rawRates), &saved); err == nil {
			for code, rate := range saved {
				code = strings.ToUpper(strings.TrimSpace(code))
				if code != "CNY" && isSupportedCurrency(code) && rate > 0 && rate <= 10000000 {
					rec.RatesX10000[code] = rate
				}
			}
		}
	}
	rec.RatesX10000["CNY"] = 10000
	rec.Revision = cellInt(row[3])
	rec.UpdatedAt = cellInt(row[4])
	return rec, nil
}

func settingsToView(rec settingsRecord) settingsView {
	rates := make(map[string]float64, len(supportedCurrencies))
	for _, def := range supportedCurrencies {
		rate := rec.RatesX10000[def.Code]
		if rate <= 0 {
			rate = def.RateX10000
		}
		rates[def.Code] = float64(rate) / 10000.0
	}
	return settingsView{
		MonthlyBudgetMinor: rec.MonthlyBudgetMinor,
		MonthlyBudget:      minorToFloat(rec.MonthlyBudgetMinor),
		RemindDays:         rec.RemindDays,
		Rates:              rates,
		Revision:           rec.Revision,
		UpdatedAt:          rec.UpdatedAt,
	}
}

func saveSettings(input settingsInput) (settingsRecord, error) {
	current, err := loadSettings()
	if err != nil {
		return settingsRecord{}, err
	}
	if input.Revision != nil && *input.Revision != current.Revision {
		return settingsRecord{}, errConflict
	}
	next := current
	next.RatesX10000 = make(map[string]int64, len(supportedCurrencies))
	if input.ResetRates {
		for _, def := range supportedCurrencies {
			next.RatesX10000[def.Code] = def.RateX10000
		}
	} else {
		for k, v := range current.RatesX10000 {
			next.RatesX10000[k] = v
		}
	}
	if input.MonthlyBudget != nil {
		minor, ok := floatToMinor(*input.MonthlyBudget)
		if !ok {
			return settingsRecord{}, errInvalid
		}
		next.MonthlyBudgetMinor = minor
	}
	if input.RemindDays != nil {
		if *input.RemindDays < 0 || *input.RemindDays > 90 {
			return settingsRecord{}, errInvalid
		}
		next.RemindDays = *input.RemindDays
	}
	if !input.ResetRates && len(input.Rates) > 0 {
		for rawCode, rawRate := range input.Rates {
			code := strings.ToUpper(strings.TrimSpace(rawCode))
			if !isSupportedCurrency(code) {
				return settingsRecord{}, errInvalid
			}
			if code == "CNY" {
				continue
			}
			if math.IsNaN(rawRate) || math.IsInf(rawRate, 0) || rawRate <= 0 || rawRate > 1000 {
				return settingsRecord{}, errInvalid
			}
			rateX := int64(math.Round(rawRate * 10000))
			if rateX <= 0 {
				return settingsRecord{}, errInvalid
			}
			next.RatesX10000[code] = rateX
		}
	}
	next.RatesX10000["CNY"] = 10000

	customOnly := map[string]int64{}
	defaults := defaultRatesMapX10000()
	for code, rate := range next.RatesX10000 {
		if code != "CNY" && rate != defaults[code] {
			customOnly[code] = rate
		}
	}
	ratesBytes, err := json.Marshal(customOnly)
	if err != nil {
		return settingsRecord{}, err
	}
	now := nowUTC().Unix()
	next.Revision = current.Revision + 1
	next.UpdatedAt = now

	_, err = appkit.Me().Table(settingsTable).InsertWith(appkit.InsertOptions{
		Columns: []string{"id", "monthly_budget_minor", "remind_days", "rates_json", "revision", "updated_at"},
		Values:  [][]any{{1, next.MonthlyBudgetMinor, next.RemindDays, string(ratesBytes), next.Revision, next.UpdatedAt}},
		OnConflict: &appkit.OnConflict{
			Columns: []string{"id"},
			Action:  "update",
			Update:  []string{"monthly_budget_minor", "remind_days", "rates_json", "revision", "updated_at"},
		},
	})
	if err != nil {
		return settingsRecord{}, err
	}
	return next, nil
}

var subColumns = []string{
	"id", "name", "provider", "category", "cycle",
	"amount_minor", "currency", "start_date", "end_date",
	"status", "auto_renew", "payment_method", "note",
	"sort_order", "revision", "created_at", "updated_at",
}

func decodeSubscriptionRow(row []any) subscriptionRecord {
	return subscriptionRecord{
		ID:            cellStr(row[0]),
		Name:          cellStr(row[1]),
		Provider:      cellStr(row[2]),
		Category:      cellStr(row[3]),
		Cycle:         cellStr(row[4]),
		AmountMinor:   cellInt(row[5]),
		Currency:      cellStr(row[6]),
		StartDate:     cellStr(row[7]),
		EndDate:       cellStr(row[8]),
		Status:        cellStr(row[9]),
		AutoRenew:     cellInt(row[10]) != 0,
		PaymentMethod: cellStr(row[11]),
		Note:          cellStr(row[12]),
		SortOrder:     cellInt(row[13]),
		Revision:      cellInt(row[14]),
		CreatedAt:     cellInt(row[15]),
		UpdatedAt:     cellInt(row[16]),
	}
}

func loadSubscriptions() ([]subscriptionRecord, error) {
	res, err := appkit.Me().Table(subscriptionsTable).Select(appkit.SelectOptions{
		Columns: subColumns,
		Order: []appkit.Order{
			{Column: "sort_order", Desc: false},
			{Column: "end_date", Desc: false},
			{Column: "created_at", Desc: true},
		},
		Limit: maxSubscriptions + 1,
	})
	if err != nil {
		return nil, err
	}
	items := make([]subscriptionRecord, 0, len(res.Rows))
	for _, row := range res.Rows {
		if len(row) < len(subColumns) {
			continue
		}
		items = append(items, decodeSubscriptionRow(row))
	}
	return items, nil
}

func loadSubscriptionByID(id string) (subscriptionRecord, error) {
	res, err := appkit.Me().Table(subscriptionsTable).Select(appkit.SelectOptions{
		Columns: subColumns,
		Where:   where(appkit.Eq("id", id)),
		Limit:   1,
	})
	if err != nil {
		return subscriptionRecord{}, err
	}
	if len(res.Rows) == 0 || len(res.Rows[0]) < len(subColumns) {
		return subscriptionRecord{}, errNotFound
	}
	return decodeSubscriptionRow(res.Rows[0]), nil
}

func countSubscriptions() (int64, error) {
	res, err := appkit.Me().Table(subscriptionsTable).Aggregate(appkit.AggregateOptions{
		Aggregates: []appkit.Agg{{Fn: "count", As: "total"}},
	})
	if err != nil || len(res.Rows) == 0 || len(res.Rows[0]) == 0 {
		return 0, err
	}
	return cellInt(res.Rows[0][0]), nil
}

func buildSubscriptionView(rec subscriptionRecord, settings settingsRecord, today time.Time) subscriptionView {
	rateX := settings.RatesX10000[rec.Currency]
	if rateX <= 0 {
		rateX = defaultRatesMapX10000()[rec.Currency]
		if rateX <= 0 {
			rateX = 10000
		}
	}
	cnyMinor := convertToCnyMinor(rec.AmountMinor, rateX)
	monthlyMinor := monthlyFromCnyMinor(cnyMinor, rec.Cycle)
	yearlyMinor := yearlyFromCnyMinor(cnyMinor, rec.Cycle)

	days := 0
	if end, ok := parseDate(rec.EndDate); ok {
		days = daysBetween(today, end)
	}
	trackable := rec.Status == "active" || rec.Status == "trial"
	expired := trackable && days < 0
	expiringSoon := trackable && days >= 0 && days <= settings.RemindDays

	return subscriptionView{
		ID:              rec.ID,
		Name:            rec.Name,
		Provider:        rec.Provider,
		Category:        rec.Category,
		Cycle:           rec.Cycle,
		AmountMinor:     rec.AmountMinor,
		Amount:          minorToFloat(rec.AmountMinor),
		Currency:        rec.Currency,
		RateToCny:       float64(rateX) / 10000.0,
		CnyAmountMinor:  cnyMinor,
		CnyAmount:       minorToFloat(cnyMinor),
		MonthlyCnyMinor: monthlyMinor,
		MonthlyCny:      minorToFloat(monthlyMinor),
		YearlyCnyMinor:  yearlyMinor,
		YearlyCny:       minorToFloat(yearlyMinor),
		StartDate:       rec.StartDate,
		EndDate:         rec.EndDate,
		DaysRemaining:   days,
		ExpiringSoon:    expiringSoon,
		Expired:         expired,
		Status:          rec.Status,
		AutoRenew:       rec.AutoRenew,
		PaymentMethod:   rec.PaymentMethod,
		Note:            rec.Note,
		SortOrder:       rec.SortOrder,
		Revision:        rec.Revision,
		CreatedAt:       rec.CreatedAt,
		UpdatedAt:       rec.UpdatedAt,
	}
}

func buildSummary(records []subscriptionRecord, settings settingsRecord, today time.Time) (billingSummary, []subscriptionView) {
	todayStr := today.Format("2006-01-02")
	monthPrefix := todayStr[:7]
	views := make([]subscriptionView, 0, len(records))
	summary := billingSummary{
		Today:              todayStr,
		TotalCount:         len(records),
		MonthlyBudgetMinor: settings.MonthlyBudgetMinor,
		MonthlyBudget:      minorToFloat(settings.MonthlyBudgetMinor),
		RemindDays:         settings.RemindDays,
		ByCategory:         []categorySummary{},
		ByCurrency:         []currencySummary{},
		Upcoming:           []subscriptionView{},
	}

	catMap := map[string]*categorySummary{}
	curMap := map[string]*currencySummary{}

	for _, rec := range records {
		v := buildSubscriptionView(rec, settings, today)
		views = append(views, v)

		switch v.Status {
		case "active":
			summary.ActiveCount++
			summary.MonthlyCnyMinor += v.MonthlyCnyMinor
			summary.YearlyCnyMinor += v.YearlyCnyMinor
			if strings.HasPrefix(v.EndDate, monthPrefix) {
				summary.DueThisMonthCount++
				summary.DueThisMonthCnyMinor += v.CnyAmountMinor
			}
			cat, ok := catMap[v.Category]
			if !ok {
				cat = &categorySummary{Category: v.Category}
				catMap[v.Category] = cat
			}
			cat.Count++
			cat.MonthlyCnyMinor += v.MonthlyCnyMinor
			cat.YearlyCnyMinor += v.YearlyCnyMinor

			cur, ok := curMap[v.Currency]
			if !ok {
				cur = &currencySummary{Currency: v.Currency, RateToCny: v.RateToCny}
				curMap[v.Currency] = cur
			}
			cur.Count++
			cur.OriginalTotalMinor += v.AmountMinor
			cur.CnyTotalMinor += v.CnyAmountMinor
			cur.MonthlyCnyMinor += v.MonthlyCnyMinor
		case "trial":
			summary.TrialCount++
		case "paused":
			summary.PausedCount++
		case "canceled":
			summary.CanceledCount++
		}

		if v.Expired {
			summary.ExpiredCount++
		} else if v.ExpiringSoon {
			summary.ExpiringSoonCount++
		}
		if v.Status == "active" || v.Status == "trial" {
			summary.Upcoming = append(summary.Upcoming, v)
		}
	}

	summary.MonthlyCny = minorToFloat(summary.MonthlyCnyMinor)
	summary.DueThisMonthCny = minorToFloat(summary.DueThisMonthCnyMinor)
	summary.YearlyCny = minorToFloat(summary.YearlyCnyMinor)

	if summary.MonthlyBudgetMinor > 0 {
		pct := float64(summary.MonthlyCnyMinor) * 100.0 / float64(summary.MonthlyBudgetMinor)
		summary.BudgetUsagePercent = math.Round(pct*10) / 10
		summary.OverBudget = summary.MonthlyCnyMinor > summary.MonthlyBudgetMinor
	}

	catIdx := map[string]int{}
	for i, key := range categoryOrder {
		catIdx[key] = i
	}
	for _, cat := range catMap {
		cat.MonthlyCny = minorToFloat(cat.MonthlyCnyMinor)
		cat.YearlyCny = minorToFloat(cat.YearlyCnyMinor)
		if summary.MonthlyCnyMinor > 0 {
			cat.SharePercent = math.Round(float64(cat.MonthlyCnyMinor)*1000.0/float64(summary.MonthlyCnyMinor)) / 10.0
		}
		summary.ByCategory = append(summary.ByCategory, *cat)
	}
	sort.Slice(summary.ByCategory, func(i, j int) bool {
		if summary.ByCategory[i].MonthlyCnyMinor != summary.ByCategory[j].MonthlyCnyMinor {
			return summary.ByCategory[i].MonthlyCnyMinor > summary.ByCategory[j].MonthlyCnyMinor
		}
		return catIdx[summary.ByCategory[i].Category] < catIdx[summary.ByCategory[j].Category]
	})

	for _, cur := range curMap {
		cur.OriginalTotal = minorToFloat(cur.OriginalTotalMinor)
		cur.CnyTotal = minorToFloat(cur.CnyTotalMinor)
		cur.MonthlyCny = minorToFloat(cur.MonthlyCnyMinor)
		summary.ByCurrency = append(summary.ByCurrency, *cur)
	}
	sort.Slice(summary.ByCurrency, func(i, j int) bool {
		if summary.ByCurrency[i].MonthlyCnyMinor != summary.ByCurrency[j].MonthlyCnyMinor {
			return summary.ByCurrency[i].MonthlyCnyMinor > summary.ByCurrency[j].MonthlyCnyMinor
		}
		return summary.ByCurrency[i].Currency < summary.ByCurrency[j].Currency
	})

	sort.Slice(summary.Upcoming, func(i, j int) bool {
		if summary.Upcoming[i].DaysRemaining != summary.Upcoming[j].DaysRemaining {
			return summary.Upcoming[i].DaysRemaining < summary.Upcoming[j].DaysRemaining
		}
		if summary.Upcoming[i].MonthlyCnyMinor != summary.Upcoming[j].MonthlyCnyMinor {
			return summary.Upcoming[i].MonthlyCnyMinor > summary.Upcoming[j].MonthlyCnyMinor
		}
		return summary.Upcoming[i].Name < summary.Upcoming[j].Name
	})

	sort.Slice(views, func(i, j int) bool {
		rank := func(status string) int {
			switch status {
			case "active":
				return 0
			case "trial":
				return 1
			case "paused":
				return 2
			default:
				return 3
			}
		}
		ri, rj := rank(views[i].Status), rank(views[j].Status)
		if ri != rj {
			return ri < rj
		}
		if views[i].EndDate != views[j].EndDate {
			return views[i].EndDate < views[j].EndDate
		}
		return views[i].MonthlyCnyMinor > views[j].MonthlyCnyMinor
	})

	return summary, views
}

func trimRunes(s string, maxLen int) string {
	s = strings.TrimSpace(s)
	if utf8.RuneCountInString(s) <= maxLen {
		return s
	}
	runes := []rune(s)
	return string(runes[:maxLen])
}

func validateNewSubscription(input subscriptionInput, today time.Time) (subscriptionRecord, string) {
	name := ""
	if input.Name != nil {
		name = strings.TrimSpace(*input.Name)
	}
	if name == "" || utf8.RuneCountInString(name) > 80 {
		return subscriptionRecord{}, "请填写 1–80 字的订阅名称"
	}
	category := "ai_chat"
	if input.Category != nil && strings.TrimSpace(*input.Category) != "" {
		category = strings.TrimSpace(*input.Category)
	}
	if !validCategories[category] {
		return subscriptionRecord{}, "AI 分类无效"
	}
	cycle := "monthly"
	if input.Cycle != nil && strings.TrimSpace(*input.Cycle) != "" {
		cycle = strings.TrimSpace(*input.Cycle)
	}
	months, ok := validCycles[cycle]
	if !ok {
		return subscriptionRecord{}, "计费周期无效"
	}
	if input.Amount == nil {
		return subscriptionRecord{}, "请填写订阅金额"
	}
	amountMinor, ok := floatToMinor(*input.Amount)
	if !ok {
		return subscriptionRecord{}, "订阅金额格式无效"
	}
	currency := "USD"
	if input.Currency != nil && strings.TrimSpace(*input.Currency) != "" {
		currency = strings.ToUpper(strings.TrimSpace(*input.Currency))
	}
	if !isSupportedCurrency(currency) {
		return subscriptionRecord{}, "不支持该币种"
	}
	startT := today
	if input.StartDate != nil && strings.TrimSpace(*input.StartDate) != "" {
		parsed, ok := parseDate(strings.TrimSpace(*input.StartDate))
		if !ok {
			return subscriptionRecord{}, "开始时间格式应为 YYYY-MM-DD"
		}
		startT = parsed
	}
	endT := addCycleMonths(startT, months)
	if input.EndDate != nil && strings.TrimSpace(*input.EndDate) != "" {
		parsed, ok := parseDate(strings.TrimSpace(*input.EndDate))
		if !ok {
			return subscriptionRecord{}, "结束时间格式应为 YYYY-MM-DD"
		}
		endT = parsed
	}
	if endT.Before(startT) {
		return subscriptionRecord{}, "结束时间不能早于开始时间"
	}
	status := "active"
	if input.Status != nil && strings.TrimSpace(*input.Status) != "" {
		status = strings.TrimSpace(*input.Status)
	}
	if !validStatuses[status] {
		return subscriptionRecord{}, "订阅状态无效"
	}
	autoRenew := true
	if input.AutoRenew != nil {
		autoRenew = *input.AutoRenew
	}
	provider := ""
	if input.Provider != nil {
		provider = trimRunes(*input.Provider, 40)
	}
	paymentMethod := ""
	if input.PaymentMethod != nil {
		paymentMethod = trimRunes(*input.PaymentMethod, 64)
	}
	note := ""
	if input.Note != nil {
		note = trimRunes(*input.Note, 300)
	}
	var sortOrder int64
	if input.SortOrder != nil {
		sortOrder = *input.SortOrder
	}
	now := nowUTC().Unix()
	return subscriptionRecord{
		ID:            newID(),
		Name:          name,
		Provider:      provider,
		Category:      category,
		Cycle:         cycle,
		AmountMinor:   amountMinor,
		Currency:      currency,
		StartDate:     startT.Format("2006-01-02"),
		EndDate:       endT.Format("2006-01-02"),
		Status:        status,
		AutoRenew:     autoRenew,
		PaymentMethod: paymentMethod,
		Note:          note,
		SortOrder:     sortOrder,
		Revision:      1,
		CreatedAt:     now,
		UpdatedAt:     now,
	}, ""
}

func applySubscriptionPatch(existing subscriptionRecord, input subscriptionInput) (subscriptionRecord, string) {
	next := existing
	if input.Name != nil {
		name := strings.TrimSpace(*input.Name)
		if name == "" || utf8.RuneCountInString(name) > 80 {
			return subscriptionRecord{}, "请填写 1–80 字的订阅名称"
		}
		next.Name = name
	}
	if input.Provider != nil {
		next.Provider = trimRunes(*input.Provider, 40)
	}
	if input.Category != nil {
		cat := strings.TrimSpace(*input.Category)
		if !validCategories[cat] {
			return subscriptionRecord{}, "AI 分类无效"
		}
		next.Category = cat
	}
	if input.Cycle != nil {
		cycle := strings.TrimSpace(*input.Cycle)
		if _, ok := validCycles[cycle]; !ok {
			return subscriptionRecord{}, "计费周期无效"
		}
		next.Cycle = cycle
	}
	if input.Amount != nil {
		minor, ok := floatToMinor(*input.Amount)
		if !ok {
			return subscriptionRecord{}, "订阅金额格式无效"
		}
		next.AmountMinor = minor
	}
	if input.Currency != nil {
		cur := strings.ToUpper(strings.TrimSpace(*input.Currency))
		if !isSupportedCurrency(cur) {
			return subscriptionRecord{}, "不支持该币种"
		}
		next.Currency = cur
	}
	if input.StartDate != nil {
		startStr := strings.TrimSpace(*input.StartDate)
		if _, ok := parseDate(startStr); !ok {
			return subscriptionRecord{}, "开始时间格式应为 YYYY-MM-DD"
		}
		next.StartDate = startStr
	}
	if input.EndDate != nil {
		endStr := strings.TrimSpace(*input.EndDate)
		if _, ok := parseDate(endStr); !ok {
			return subscriptionRecord{}, "结束时间格式应为 YYYY-MM-DD"
		}
		next.EndDate = endStr
	}
	startT, ok1 := parseDate(next.StartDate)
	endT, ok2 := parseDate(next.EndDate)
	if !ok1 || !ok2 || endT.Before(startT) {
		return subscriptionRecord{}, "结束时间不能早于开始时间"
	}
	if input.Status != nil {
		st := strings.TrimSpace(*input.Status)
		if !validStatuses[st] {
			return subscriptionRecord{}, "订阅状态无效"
		}
		next.Status = st
	}
	if input.AutoRenew != nil {
		next.AutoRenew = *input.AutoRenew
	}
	if input.PaymentMethod != nil {
		next.PaymentMethod = trimRunes(*input.PaymentMethod, 64)
	}
	if input.Note != nil {
		next.Note = trimRunes(*input.Note, 300)
	}
	if input.SortOrder != nil {
		next.SortOrder = *input.SortOrder
	}
	next.Revision = existing.Revision + 1
	next.UpdatedAt = nowUTC().Unix()
	return next, ""
}

func insertSubscription(rec subscriptionRecord) error {
	count, err := countSubscriptions()
	if err != nil {
		return err
	}
	if count >= maxSubscriptions {
		return errLimit
	}
	autoRenew := 0
	if rec.AutoRenew {
		autoRenew = 1
	}
	_, err = appkit.Me().Table(subscriptionsTable).Insert(subColumns, []any{
		rec.ID, rec.Name, rec.Provider, rec.Category, rec.Cycle,
		rec.AmountMinor, rec.Currency, rec.StartDate, rec.EndDate,
		rec.Status, autoRenew, rec.PaymentMethod, rec.Note,
		rec.SortOrder, rec.Revision, rec.CreatedAt, rec.UpdatedAt,
	})
	return err
}

func updateSubscriptionRecord(existing subscriptionRecord, next subscriptionRecord) error {
	autoRenew := 0
	if next.AutoRenew {
		autoRenew = 1
	}
	affected, err := appkit.Me().Table(subscriptionsTable).Update(map[string]any{
		"name":           next.Name,
		"provider":       next.Provider,
		"category":       next.Category,
		"cycle":          next.Cycle,
		"amount_minor":   next.AmountMinor,
		"currency":       next.Currency,
		"start_date":     next.StartDate,
		"end_date":       next.EndDate,
		"status":         next.Status,
		"auto_renew":     autoRenew,
		"payment_method": next.PaymentMethod,
		"note":           next.Note,
		"sort_order":     next.SortOrder,
		"revision":       next.Revision,
		"updated_at":     next.UpdatedAt,
	}, where(appkit.And(appkit.Eq("id", existing.ID), appkit.Eq("revision", existing.Revision))))
	if err != nil {
		return err
	}
	if affected == 0 {
		return errConflict
	}
	return nil
}

func handleOverview(c *appkit.Context) {
	if !requireUser(c) {
		return
	}
	today := resolveToday(c.Query().Get("today"))
	settings, err := loadSettings()
	if err != nil {
		c.Error(http.StatusInternalServerError, "读取账单设置失败")
		return
	}
	records, err := loadSubscriptions()
	if err != nil {
		c.Error(http.StatusInternalServerError, "读取订阅列表失败")
		return
	}
	summary, views := buildSummary(records, settings, today)
	c.JSON(http.StatusOK, overviewPayload{
		OK:            true,
		Today:         today.Format("2006-01-02"),
		Summary:       summary,
		Settings:      settingsToView(settings),
		DefaultRates:  defaultRatesFloat(),
		Subscriptions: views,
	})
}

func handleSummary(c *appkit.Context) {
	if !requireUser(c) {
		return
	}
	today := resolveToday(c.Query().Get("today"))
	settings, err := loadSettings()
	if err != nil {
		c.Error(http.StatusInternalServerError, "读取账单设置失败")
		return
	}
	records, err := loadSubscriptions()
	if err != nil {
		c.Error(http.StatusInternalServerError, "读取订阅列表失败")
		return
	}
	summary, _ := buildSummary(records, settings, today)
	c.JSON(http.StatusOK, map[string]any{
		"ok":      true,
		"summary": summary,
	})
}

func handleListSubscriptions(c *appkit.Context) {
	if !requireUser(c) {
		return
	}
	today := resolveToday(c.Query().Get("today"))
	statusFilter := strings.TrimSpace(c.Query().Get("status"))
	categoryFilter := strings.TrimSpace(c.Query().Get("category"))
	settings, err := loadSettings()
	if err != nil {
		c.Error(http.StatusInternalServerError, "读取账单设置失败")
		return
	}
	records, err := loadSubscriptions()
	if err != nil {
		c.Error(http.StatusInternalServerError, "读取订阅列表失败")
		return
	}
	_, views := buildSummary(records, settings, today)
	filtered := make([]subscriptionView, 0, len(views))
	for _, item := range views {
		if statusFilter != "" && statusFilter != "all" && item.Status != statusFilter {
			continue
		}
		if categoryFilter != "" && categoryFilter != "all" && item.Category != categoryFilter {
			continue
		}
		filtered = append(filtered, item)
	}
	c.JSON(http.StatusOK, map[string]any{
		"ok":            true,
		"today":         today.Format("2006-01-02"),
		"subscriptions": filtered,
	})
}

func handleCreateSubscription(c *appkit.Context) {
	if !requireUser(c) {
		return
	}
	var input subscriptionInput
	if !decodeJSON(c, &input, false) {
		return
	}
	today := resolveToday(c.Query().Get("today"))
	rec, msg := validateNewSubscription(input, today)
	if msg != "" {
		c.Error(http.StatusBadRequest, msg)
		return
	}
	if err := insertSubscription(rec); err != nil {
		if errors.Is(err, errLimit) {
			c.Error(http.StatusConflict, "订阅数量已达上限（最多 200 条）")
			return
		}
		c.Error(http.StatusInternalServerError, "保存订阅失败")
		return
	}
	settings, err := loadSettings()
	if err != nil {
		c.Error(http.StatusInternalServerError, "读取账单设置失败")
		return
	}
	c.JSON(http.StatusCreated, map[string]any{
		"ok":           true,
		"subscription": buildSubscriptionView(rec, settings, today),
	})
}

func handleUpdateSubscription(c *appkit.Context) {
	if !requireUser(c) {
		return
	}
	id := strings.TrimSpace(c.Param("id"))
	if !validID(id) {
		c.Error(http.StatusNotFound, "订阅记录不存在")
		return
	}
	var input subscriptionInput
	if !decodeJSON(c, &input, false) {
		return
	}
	existing, err := loadSubscriptionByID(id)
	if err != nil {
		if errors.Is(err, errNotFound) {
			c.Error(http.StatusNotFound, "订阅记录不存在")
			return
		}
		c.Error(http.StatusInternalServerError, "读取订阅失败")
		return
	}
	if input.Revision != nil && *input.Revision != existing.Revision {
		c.Error(http.StatusConflict, "该订阅已在其他窗口更新，请刷新后重试")
		return
	}
	next, msg := applySubscriptionPatch(existing, input)
	if msg != "" {
		c.Error(http.StatusBadRequest, msg)
		return
	}
	if err := updateSubscriptionRecord(existing, next); err != nil {
		if errors.Is(err, errConflict) {
			c.Error(http.StatusConflict, "该订阅已在其他窗口更新，请刷新后重试")
			return
		}
		c.Error(http.StatusInternalServerError, "更新订阅失败")
		return
	}
	today := resolveToday(c.Query().Get("today"))
	settings, err := loadSettings()
	if err != nil {
		c.Error(http.StatusInternalServerError, "读取账单设置失败")
		return
	}
	c.JSON(http.StatusOK, map[string]any{
		"ok":           true,
		"subscription": buildSubscriptionView(next, settings, today),
	})
}

func handleRenewSubscription(c *appkit.Context) {
	if !requireUser(c) {
		return
	}
	id := strings.TrimSpace(c.Param("id"))
	if !validID(id) {
		c.Error(http.StatusNotFound, "订阅记录不存在")
		return
	}
	var body struct {
		Revision *int64 `json:"revision"`
	}
	if !decodeJSON(c, &body, true) {
		return
	}
	existing, err := loadSubscriptionByID(id)
	if err != nil {
		if errors.Is(err, errNotFound) {
			c.Error(http.StatusNotFound, "订阅记录不存在")
			return
		}
		c.Error(http.StatusInternalServerError, "读取订阅失败")
		return
	}
	if body.Revision != nil && *body.Revision != existing.Revision {
		c.Error(http.StatusConflict, "该订阅已在其他窗口更新，请刷新后重试")
		return
	}
	today := resolveToday(c.Query().Get("today"))
	endT, ok := parseDate(existing.EndDate)
	if !ok {
		endT = today
	}
	months := validCycles[existing.Cycle]
	if months <= 0 {
		months = 1
	}
	next := existing
	next.StartDate = endT.Format("2006-01-02")
	next.EndDate = addCycleMonths(endT, months).Format("2006-01-02")
	next.Status = "active"
	next.Revision = existing.Revision + 1
	next.UpdatedAt = nowUTC().Unix()

	if err := updateSubscriptionRecord(existing, next); err != nil {
		if errors.Is(err, errConflict) {
			c.Error(http.StatusConflict, "该订阅已在其他窗口更新，请刷新后重试")
			return
		}
		c.Error(http.StatusInternalServerError, "续期失败")
		return
	}
	settings, err := loadSettings()
	if err != nil {
		c.Error(http.StatusInternalServerError, "读取账单设置失败")
		return
	}
	c.JSON(http.StatusOK, map[string]any{
		"ok":           true,
		"subscription": buildSubscriptionView(next, settings, today),
	})
}

func handleDeleteSubscription(c *appkit.Context) {
	if !requireUser(c) {
		return
	}
	id := strings.TrimSpace(c.Param("id"))
	if !validID(id) {
		c.Error(http.StatusNotFound, "订阅记录不存在")
		return
	}
	affected, err := appkit.Me().Table(subscriptionsTable).Delete(where(appkit.Eq("id", id)))
	if err != nil {
		c.Error(http.StatusInternalServerError, "删除订阅失败")
		return
	}
	if affected == 0 {
		c.Error(http.StatusNotFound, "订阅记录不存在")
		return
	}
	c.JSON(http.StatusOK, map[string]any{"ok": true, "id": id})
}

func handleUpdateSettings(c *appkit.Context) {
	if !requireUser(c) {
		return
	}
	var input settingsInput
	if !decodeJSON(c, &input, false) {
		return
	}
	next, err := saveSettings(input)
	if err != nil {
		switch {
		case errors.Is(err, errConflict):
			c.Error(http.StatusConflict, "设置已在其他窗口更新，请刷新后重试")
		case errors.Is(err, errInvalid):
			c.Error(http.StatusBadRequest, "预算、提醒天数或汇率参数无效")
		default:
			c.Error(http.StatusInternalServerError, "保存设置失败")
		}
		return
	}
	c.JSON(http.StatusOK, map[string]any{
		"ok":           true,
		"settings":     settingsToView(next),
		"defaultRates": defaultRatesFloat(),
	})
}

// --- MCP Tools ---

// ---- 到期提醒 ----
//
// 应用自己不计时：成员在系统窗口里选好时间，由系统到点以成员的身份调用 /jobs/check-due。

const remindedKey = "due-reminded"

// dueItem 是这次要提醒的一项订阅。
type dueItem struct {
	rec  subscriptionRecord
	days int
}

// dueReminders 挑出要提醒的订阅：进入提前天数时提醒一次，最后一天再提醒一次。
// reminded 记着每项订阅上次为哪个到期日提醒过，返回值是这次提醒后应保存的内容。
func dueReminders(records []subscriptionRecord, remindDays int, today time.Time, reminded map[string]string) ([]dueItem, map[string]string) {
	due, next := []dueItem{}, map[string]string{}
	for _, rec := range records {
		end, ok := parseDate(rec.EndDate)
		if !ok || rec.Status != "active" && rec.Status != "trial" {
			continue
		}
		days := daysBetween(today, end)
		if days < 0 || days > remindDays {
			continue
		}
		mark := rec.EndDate
		if days == 0 {
			mark += " last"
		}
		if last := reminded[rec.ID]; last != mark && last != rec.EndDate+" last" {
			due = append(due, dueItem{rec, days})
		}
		next[rec.ID] = mark
	}
	slices.SortStableFunc(due, func(a, b dueItem) int { return a.days - b.days })
	return due, next
}

func dueText(items []dueItem, en bool) (title, body string) {
	lines := make([]string, 0, len(items))
	for i, item := range items {
		if i == 5 {
			if en {
				lines = append(lines, fmt.Sprintf("and %d more", len(items)-i))
			} else {
				lines = append(lines, fmt.Sprintf("另有 %d 项", len(items)-i))
			}
			break
		}
		when := fmt.Sprintf("%d 天后到期", item.days)
		switch {
		case en && item.days == 0:
			when = "ends today"
		case en && item.days == 1:
			when = "ends tomorrow"
		case en:
			when = fmt.Sprintf("ends in %d days", item.days)
		case item.days == 0:
			when = "今天到期"
		case item.days == 1:
			when = "明天到期"
		}
		if en {
			lines = append(lines, item.rec.Name+" "+when)
		} else {
			lines = append(lines, item.rec.Name+"："+when)
		}
	}
	title = fmt.Sprintf("%d 项 AI 订阅即将到期", len(items))
	if en {
		title = fmt.Sprintf("%d AI subscriptions are about to end", len(items))
		if len(items) == 1 {
			title = "An AI subscription is about to end"
		}
	}
	return title, strings.Join(lines, "\n")
}

func handleCheckDue(c *appkit.Context) {
	if !requireUser(c) {
		return
	}
	event, err := schedules.Parse(c)
	if err != nil {
		c.Error(http.StatusBadRequest, "请求格式无效")
		return
	}
	date, _, _ := strings.Cut(event.LocalTime, "T")
	settings, err := loadSettings()
	if err != nil {
		c.Error(http.StatusInternalServerError, "读取账单设置失败")
		return
	}
	records, err := loadSubscriptions()
	if err != nil {
		c.Error(http.StatusInternalServerError, "读取订阅列表失败")
		return
	}
	store, reminded := appkit.KV("account"), map[string]string{}
	if _, err := store.Get(remindedKey, &reminded); err != nil {
		c.Error(http.StatusInternalServerError, "读取提醒记录失败")
		return
	}
	en := strings.HasPrefix(strings.ToLower(c.Locale()), "en")
	due, next := dueReminders(records, settings.RemindDays, resolveToday(date), reminded)
	summary := "没有需要提醒的订阅"
	if en {
		summary = "Nothing to remind you of"
	}
	if len(due) > 0 {
		title, body := dueText(due, en)
		if err := appkit.NotifySend(title, body, 0); err != nil {
			c.Error(http.StatusBadGateway, "发送提醒失败")
			return
		}
		summary = fmt.Sprintf("已提醒 %d 项订阅即将到期", len(due))
		if en {
			summary = fmt.Sprintf("Reminded you of %d subscriptions", len(due))
		}
	}
	// 先提醒再保存：中断后重做时最多重复提醒一次，不会漏掉。
	if !maps.Equal(reminded, next) {
		if _, err := store.Set(remindedKey, next); err != nil {
			c.Error(http.StatusInternalServerError, "保存提醒记录失败")
			return
		}
	}
	c.JSON(http.StatusOK, map[string]any{"ok": true, "summary": summary})
}

func registerTools(r *appkit.Router) {
	r.Post("/tools/get-summary", handleToolGetSummary)
	r.Post("/tools/list-subscriptions", handleToolListSubscriptions)
	r.Post("/tools/create-subscription", handleToolCreateSubscription)
	r.Post("/tools/update-subscription", handleToolUpdateSubscription)
	r.Post("/tools/renew-subscription", handleToolRenewSubscription)
	r.Post("/tools/delete-subscription", handleToolDeleteSubscription)
	r.Post("/tools/update-settings", handleToolUpdateSettings)
}

func handleToolGetSummary(c *appkit.Context) {
	if !requireUser(c) {
		return
	}
	var args struct {
		Today string `json:"today"`
	}
	if !decodeJSON(c, &args, true) {
		return
	}
	today := resolveToday(args.Today)
	settings, err := loadSettings()
	if err != nil {
		c.Error(http.StatusInternalServerError, "读取账单设置失败")
		return
	}
	records, err := loadSubscriptions()
	if err != nil {
		c.Error(http.StatusInternalServerError, "读取订阅列表失败")
		return
	}
	summary, _ := buildSummary(records, settings, today)
	c.JSON(http.StatusOK, map[string]any{
		"ok":      true,
		"summary": summary,
		"rates":   settingsToView(settings).Rates,
	})
}

func handleToolListSubscriptions(c *appkit.Context) {
	if !requireUser(c) {
		return
	}
	var args struct {
		Status   string `json:"status"`
		Category string `json:"category"`
		Today    string `json:"today"`
	}
	if !decodeJSON(c, &args, true) {
		return
	}
	today := resolveToday(args.Today)
	settings, err := loadSettings()
	if err != nil {
		c.Error(http.StatusInternalServerError, "读取账单设置失败")
		return
	}
	records, err := loadSubscriptions()
	if err != nil {
		c.Error(http.StatusInternalServerError, "读取订阅列表失败")
		return
	}
	summary, views := buildSummary(records, settings, today)
	filtered := make([]subscriptionView, 0, len(views))
	for _, item := range views {
		if args.Status != "" && args.Status != "all" && item.Status != args.Status {
			continue
		}
		if args.Category != "" && args.Category != "all" && item.Category != args.Category {
			continue
		}
		filtered = append(filtered, item)
	}
	c.JSON(http.StatusOK, map[string]any{
		"ok":            true,
		"today":         summary.Today,
		"monthlyCny":    summary.MonthlyCny,
		"yearlyCny":     summary.YearlyCny,
		"subscriptions": filtered,
	})
}

func handleToolCreateSubscription(c *appkit.Context) {
	handleCreateSubscription(c)
}

func handleToolUpdateSubscription(c *appkit.Context) {
	if !requireUser(c) {
		return
	}
	var args struct {
		ID string `json:"id"`
		subscriptionInput
	}
	if !decodeJSON(c, &args, false) {
		return
	}
	id := strings.TrimSpace(args.ID)
	if !validID(id) {
		c.Error(http.StatusNotFound, "订阅记录不存在")
		return
	}
	existing, err := loadSubscriptionByID(id)
	if err != nil {
		if errors.Is(err, errNotFound) {
			c.Error(http.StatusNotFound, "订阅记录不存在")
			return
		}
		c.Error(http.StatusInternalServerError, "读取订阅失败")
		return
	}
	next, msg := applySubscriptionPatch(existing, args.subscriptionInput)
	if msg != "" {
		c.Error(http.StatusBadRequest, msg)
		return
	}
	if err := updateSubscriptionRecord(existing, next); err != nil {
		if errors.Is(err, errConflict) {
			c.Error(http.StatusConflict, "该订阅已在其他窗口更新，请重试")
			return
		}
		c.Error(http.StatusInternalServerError, "更新订阅失败")
		return
	}
	today := resolveToday("")
	settings, err := loadSettings()
	if err != nil {
		c.Error(http.StatusInternalServerError, "读取账单设置失败")
		return
	}
	c.JSON(http.StatusOK, map[string]any{
		"ok":           true,
		"subscription": buildSubscriptionView(next, settings, today),
	})
}

func handleToolRenewSubscription(c *appkit.Context) {
	if !requireUser(c) {
		return
	}
	var args struct {
		ID string `json:"id"`
	}
	if !decodeJSON(c, &args, false) {
		return
	}
	id := strings.TrimSpace(args.ID)
	if !validID(id) {
		c.Error(http.StatusNotFound, "订阅记录不存在")
		return
	}
	existing, err := loadSubscriptionByID(id)
	if err != nil {
		if errors.Is(err, errNotFound) {
			c.Error(http.StatusNotFound, "订阅记录不存在")
			return
		}
		c.Error(http.StatusInternalServerError, "读取订阅失败")
		return
	}
	today := resolveToday("")
	endT, ok := parseDate(existing.EndDate)
	if !ok {
		endT = today
	}
	months := validCycles[existing.Cycle]
	if months <= 0 {
		months = 1
	}
	next := existing
	next.StartDate = endT.Format("2006-01-02")
	next.EndDate = addCycleMonths(endT, months).Format("2006-01-02")
	next.Status = "active"
	next.Revision = existing.Revision + 1
	next.UpdatedAt = nowUTC().Unix()
	if err := updateSubscriptionRecord(existing, next); err != nil {
		c.Error(http.StatusInternalServerError, "续期失败")
		return
	}
	settings, err := loadSettings()
	if err != nil {
		c.Error(http.StatusInternalServerError, "读取账单设置失败")
		return
	}
	c.JSON(http.StatusOK, map[string]any{
		"ok":           true,
		"subscription": buildSubscriptionView(next, settings, today),
	})
}

func handleToolDeleteSubscription(c *appkit.Context) {
	if !requireUser(c) {
		return
	}
	var args struct {
		ID string `json:"id"`
	}
	if !decodeJSON(c, &args, false) {
		return
	}
	id := strings.TrimSpace(args.ID)
	if !validID(id) {
		c.Error(http.StatusNotFound, "订阅记录不存在")
		return
	}
	affected, err := appkit.Me().Table(subscriptionsTable).Delete(where(appkit.Eq("id", id)))
	if err != nil {
		c.Error(http.StatusInternalServerError, "删除订阅失败")
		return
	}
	if affected == 0 {
		c.Error(http.StatusNotFound, "订阅记录不存在")
		return
	}
	c.JSON(http.StatusOK, map[string]any{"ok": true, "id": id})
}

func handleToolUpdateSettings(c *appkit.Context) {
	handleUpdateSettings(c)
}

//go:wasmexport handle
func handle() int32 { return appkit.Dispatch(buildRouter()) }

func main() {}
