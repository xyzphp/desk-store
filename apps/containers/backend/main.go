// Package main 是容器管理应用的后端：只实现 MCP 工具。每个工具经平台能力
// containers.request 调用网关的容器引擎；分类保护、AI 白名单、限流与操作日志
// 都由网关执行，这里只做参数校验和结果裁剪（环境变量值、凭据、终端内容不会返回）。
package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"

	"github.com/xyzphp/desk-store/sdk/appkit"
)

var (
	hostPattern = regexp.MustCompile(`^(|local|[0-9]{1,19})$`)
	refPattern  = regexp.MustCompile(`^(docker:[a-f0-9]{64}|app:[a-z0-9][a-z0-9-]{0,62}|sandbox:[A-Za-z0-9_-]{1,64})$`)
)

const outputTail = 4000

func buildRouter() *appkit.Router {
	r := appkit.NewRouter()
	r.Post("/tools/host-overview", toolHostOverview)
	r.Post("/tools/list-containers", toolListContainers)
	r.Post("/tools/get-container", toolGetContainer)
	r.Post("/tools/container-logs", toolContainerLogs)
	r.Post("/tools/list-stacks", toolListStacks)
	r.Post("/tools/get-stack", toolGetStack)
	r.Post("/tools/list-images", toolListImages)
	r.Post("/tools/start-container", toolLifecycle("start"))
	r.Post("/tools/stop-container", toolLifecycle("stop"))
	r.Post("/tools/restart-container", toolLifecycle("restart"))
	r.Post("/tools/redeploy-stack", toolRedeployStack)
	return r
}

// engineError carries the gateway's status and message back to the caller.
type engineError struct {
	status  int
	message string
}

func (e *engineError) Error() string { return e.message }

// engine calls the container engine capability and decodes its JSON body.
func engine(method, path string, query map[string]string, body any, dst any) error {
	params := map[string]any{"method": method, "path": path}
	if len(query) > 0 {
		values := url.Values{}
		for key, value := range query {
			values.Set(key, value)
		}
		params["query"] = values.Encode()
	}
	if body != nil {
		params["body"] = body
	}
	var resp struct {
		Status int             `json:"status"`
		Body   json.RawMessage `json:"body"`
	}
	if err := appkit.PlatformCall("containers.request", params, &resp); err != nil {
		return &engineError{status: http.StatusBadGateway, message: "容器引擎不可用：" + err.Error()}
	}
	if resp.Status >= 400 {
		var failure struct {
			Error string `json:"error"`
		}
		_ = json.Unmarshal(resp.Body, &failure)
		if failure.Error == "" {
			failure.Error = "容器引擎返回错误 " + strconv.Itoa(resp.Status)
		}
		return &engineError{status: resp.Status, message: failure.Error}
	}
	if dst == nil {
		return nil
	}
	if err := json.Unmarshal(resp.Body, dst); err != nil {
		return &engineError{status: http.StatusBadGateway, message: "容器引擎返回的数据无法解析"}
	}
	return nil
}

func fail(c *appkit.Context, err error) {
	var e *engineError
	if errors.As(err, &e) {
		status := e.status
		if status < 400 || status > 599 {
			status = http.StatusBadGateway
		}
		c.Error(status, e.message)
		return
	}
	c.Error(http.StatusBadRequest, err.Error())
}

// decode reads the tool arguments strictly; unknown fields are rejected.
func decode(c *appkit.Context, dst any) bool {
	raw, err := c.Body()
	if err != nil || len(raw) > 8<<10 {
		c.Error(http.StatusBadRequest, "参数无效")
		return false
	}
	if len(bytes.TrimSpace(raw)) == 0 {
		raw = []byte("{}")
	}
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	if err := dec.Decode(dst); err != nil {
		c.Error(http.StatusBadRequest, "参数无效："+err.Error())
		return false
	}
	var trailing any
	if err := dec.Decode(&trailing); err != io.EOF {
		c.Error(http.StatusBadRequest, "参数无效")
		return false
	}
	return true
}

func hostQuery(host string) (map[string]string, error) {
	host = strings.TrimSpace(host)
	if !hostPattern.MatchString(host) {
		return nil, errors.New("节点编号无效")
	}
	q := map[string]string{}
	if host != "" {
		q["host"] = host
	}
	return q, nil
}

func checkRef(id string) error {
	if !refPattern.MatchString(id) {
		return errors.New("容器标识无效，应为 app:<应用>、sandbox:<实例> 或 docker:<64 位 ID>")
	}
	return nil
}

func tail(text string, limit int) string {
	if len(text) <= limit {
		return text
	}
	cut := text[len(text)-limit:]
	if i := strings.IndexByte(cut, '\n'); i >= 0 && i < len(cut)-1 {
		cut = cut[i+1:]
	}
	return "…\n" + cut
}

type hostArgs struct {
	Host string `json:"host"`
}

func toolHostOverview(c *appkit.Context) {
	var args hostArgs
	if !decode(c, &args) {
		return
	}
	q, err := hostQuery(args.Host)
	if err != nil {
		fail(c, err)
		return
	}
	var out map[string]any
	if err := engine("GET", "overview", q, nil, &out); err != nil {
		fail(c, err)
		return
	}
	delete(out, "ok")
	c.JSON(http.StatusOK, out)
}

// sample is the subset of a metrics sample worth showing to a model.
type sample struct {
	At          int64   `json:"t"`
	CPU         float64 `json:"cpu"`
	Memory      uint64  `json:"mem"`
	MemoryLimit uint64  `json:"memLimit"`
	NetRx       float64 `json:"rx"`
	NetTx       float64 `json:"tx"`
}

type item struct {
	ID        string   `json:"id"`
	Host      int64    `json:"host"`
	Name      string   `json:"name"`
	Image     string   `json:"image"`
	State     string   `json:"state"`
	Status    string   `json:"status"`
	Category  string   `json:"category"`
	App       string   `json:"app,omitempty"`
	Stack     string   `json:"stack,omitempty"`
	StackID   int64    `json:"stackId,omitempty"`
	Service   string   `json:"service,omitempty"`
	Owner     string   `json:"owner,omitempty"`
	Agent     string   `json:"agent,omitempty"`
	Protected bool     `json:"protected"`
	AIActions []string `json:"aiActions"`
	Metrics   *sample  `json:"metrics,omitempty"`
}

func toolListContainers(c *appkit.Context) {
	var args struct {
		Host     string `json:"host"`
		State    string `json:"state"`
		Category string `json:"category"`
		Q        string `json:"q"`
	}
	if !decode(c, &args) {
		return
	}
	q, err := hostQuery(args.Host)
	if err != nil {
		fail(c, err)
		return
	}
	switch args.State {
	case "", "all", "running", "stopped", "unhealthy":
	default:
		fail(c, errors.New("state 只能是 all、running、stopped 或 unhealthy"))
		return
	}
	if args.State != "" && args.State != "all" {
		q["state"] = args.State
	}
	if args.Category != "" {
		q["category"] = args.Category
	}
	if q2 := strings.TrimSpace(args.Q); q2 != "" {
		if len([]rune(q2)) > 80 {
			fail(c, errors.New("关键词过长"))
			return
		}
		q["q"] = q2
	}
	var out struct {
		Items []item `json:"items"`
	}
	if err := engine("GET", "items", q, nil, &out); err != nil {
		fail(c, err)
		return
	}
	const limit = 200
	truncated := len(out.Items) > limit
	if truncated {
		out.Items = out.Items[:limit]
	}
	c.JSON(http.StatusOK, map[string]any{"items": out.Items, "count": len(out.Items), "truncated": truncated})
}

type idArgs struct {
	Host string `json:"host"`
	ID   string `json:"id"`
}

func toolGetContainer(c *appkit.Context) {
	var args idArgs
	if !decode(c, &args) {
		return
	}
	q, err := hostQuery(args.Host)
	if err == nil {
		err = checkRef(args.ID)
	}
	if err != nil {
		fail(c, err)
		return
	}
	q["range"] = "1h"
	var out struct {
		Item    item            `json:"item"`
		Config  json.RawMessage `json:"config"`
		Live    *sample         `json:"live"`
		History []sample        `json:"history"`
		Stale   bool            `json:"stale"`
	}
	if err := engine("GET", "items/"+args.ID, q, nil, &out); err != nil {
		fail(c, err)
		return
	}
	c.JSON(http.StatusOK, map[string]any{"item": out.Item, "config": out.Config, "live": out.Live, "stale": out.Stale, "lastHour": summarize(out.History)})
}

// summarize reduces an hour of samples to averages and peaks.
func summarize(history []sample) map[string]any {
	if len(history) == 0 {
		return map[string]any{"points": 0}
	}
	var cpuSum, cpuMax float64
	var memMax, memLimit uint64
	for _, s := range history {
		cpuSum += s.CPU
		cpuMax = max(cpuMax, s.CPU)
		memMax = max(memMax, s.Memory)
		if s.MemoryLimit > 0 {
			memLimit = s.MemoryLimit
		}
	}
	last := history[len(history)-1]
	return map[string]any{
		"points":        len(history),
		"cpuAvgPercent": round1(cpuSum / float64(len(history))),
		"cpuMaxPercent": round1(cpuMax),
		"memoryMax":     memMax,
		"memoryLast":    last.Memory,
		"memoryLimit":   memLimit,
	}
}

func round1(v float64) float64 {
	return float64(int64(v*10+0.5)) / 10
}

func toolContainerLogs(c *appkit.Context) {
	var args struct {
		Host string `json:"host"`
		ID   string `json:"id"`
		Tail int    `json:"tail"`
	}
	if !decode(c, &args) {
		return
	}
	q, err := hostQuery(args.Host)
	if err == nil {
		err = checkRef(args.ID)
	}
	if err != nil {
		fail(c, err)
		return
	}
	if args.Tail <= 0 {
		args.Tail = 200
	}
	q["tail"] = strconv.Itoa(min(args.Tail, 500))
	var out struct {
		Lines []string `json:"lines"`
	}
	if err := engine("GET", "items/"+args.ID+"/logs", q, nil, &out); err != nil {
		fail(c, err)
		return
	}
	c.JSON(http.StatusOK, map[string]any{"lines": out.Lines, "count": len(out.Lines)})
}

func toolListStacks(c *appkit.Context) {
	var args hostArgs
	if !decode(c, &args) {
		return
	}
	q, err := hostQuery(args.Host)
	if err != nil {
		fail(c, err)
		return
	}
	var out map[string]any
	if err := engine("GET", "stacks", q, nil, &out); err != nil {
		fail(c, err)
		return
	}
	delete(out, "ok")
	c.JSON(http.StatusOK, out)
}

func toolGetStack(c *appkit.Context) {
	var args struct {
		Host string `json:"host"`
		ID   int64  `json:"id"`
	}
	if !decode(c, &args) {
		return
	}
	q, err := hostQuery(args.Host)
	if err != nil {
		fail(c, err)
		return
	}
	if args.ID <= 0 {
		fail(c, errors.New("编排编号无效"))
		return
	}
	var out struct {
		Stack            json.RawMessage `json:"stack"`
		Services         json.RawMessage `json:"services"`
		DeployedRevision int64           `json:"deployedRevision"`
		Revisions        []struct {
			Revision     int64    `json:"revision"`
			EnvNames     []string `json:"envNames"`
			Source       string   `json:"source"`
			CreatedAt    int64    `json:"createdAt"`
			DeployedAt   int64    `json:"deployedAt"`
			DeployActor  string   `json:"deployActor"`
			DeployResult string   `json:"deployResult"`
		} `json:"revisions"`
		LastOutput string `json:"lastOutput"`
	}
	if err := engine("GET", fmt.Sprintf("stacks/%d", args.ID), q, nil, &out); err != nil {
		fail(c, err)
		return
	}
	// compose 正文可能写有明文配置，这里只给服务、修订与部署结果。
	if len(out.Revisions) > 5 {
		out.Revisions = out.Revisions[:5]
	}
	c.JSON(http.StatusOK, map[string]any{"stack": out.Stack, "services": out.Services, "deployedRevision": out.DeployedRevision,
		"revisions": out.Revisions, "lastOutput": tail(out.LastOutput, outputTail)})
}

func toolListImages(c *appkit.Context) {
	var args hostArgs
	if !decode(c, &args) {
		return
	}
	q, err := hostQuery(args.Host)
	if err != nil {
		fail(c, err)
		return
	}
	var out struct {
		Images []json.RawMessage `json:"images"`
	}
	if err := engine("GET", "images", q, nil, &out); err != nil {
		fail(c, err)
		return
	}
	c.JSON(http.StatusOK, map[string]any{"images": out.Images, "count": len(out.Images)})
}

func toolLifecycle(action string) func(*appkit.Context) {
	return func(c *appkit.Context) {
		var args idArgs
		if !decode(c, &args) {
			return
		}
		q, err := hostQuery(args.Host)
		if err == nil {
			err = checkRef(args.ID)
		}
		if err != nil {
			fail(c, err)
			return
		}
		if err := engine("POST", "items/"+args.ID+"/"+action, q, map[string]any{}, nil); err != nil {
			fail(c, err)
			return
		}
		c.JSON(http.StatusOK, map[string]any{"ok": true, "id": args.ID, "action": action})
	}
}

func toolRedeployStack(c *appkit.Context) {
	var args struct {
		Host string `json:"host"`
		ID   int64  `json:"id"`
		Pull bool   `json:"pull"`
	}
	if !decode(c, &args) {
		return
	}
	q, err := hostQuery(args.Host)
	if err != nil {
		fail(c, err)
		return
	}
	if args.ID <= 0 {
		fail(c, errors.New("编排编号无效"))
		return
	}
	var out struct {
		Job string `json:"job"`
	}
	if err := engine("POST", fmt.Sprintf("stacks/%d/deploy", args.ID), q, map[string]any{"pull": args.Pull}, &out); err != nil {
		fail(c, err)
		return
	}
	c.JSON(http.StatusAccepted, map[string]any{"ok": true, "job": out.Job, "hint": "部署在后台进行，稍后用 get_stack 查看结果"})
}

//go:wasmexport handle
func handle() int32 {
	return appkit.Dispatch(buildRouter())
}

func main() {}
