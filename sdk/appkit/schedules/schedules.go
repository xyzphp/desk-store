// Package schedules 解析成员设置的定时（backend.schedule_actions）到点时的请求。
//
// 它与 appkit 分开：appkit 有任何改动，所有使用它的应用编译结果都会变化并需要升版本，
// 放在这里则只影响引入它的应用。
package schedules

import (
	"encoding/json"

	"github.com/xyzphp/desk-store/sdk/appkit"
)

// Event 是请求体中的载荷，调用者（c.User()）就是设置任务的成员。
type Event struct {
	Action     string          `json:"action"`
	ScheduleID string          `json:"schedule_id"`
	Params     json.RawMessage `json:"params"`
	// RunID 标识这一次执行，中断后重做时不变，可以用来避免重复处理。
	RunID string `json:"run_id"`
	// ScheduledAt 是计划时间，补做和手动运行时早于或等于 TriggeredAt。
	ScheduledAt int64 `json:"scheduled_at"`
	TriggeredAt int64 `json:"triggered_at"`
	// Zone 是成员为任务选择的时区，LocalTime 是此刻在该时区的时间（2006-01-02T15:04）。
	Zone      string `json:"zone"`
	LocalTime string `json:"local_time"`
}

// Parse 解析请求体。
func Parse(c *appkit.Context) (Event, error) {
	var event Event
	err := c.BindJSON(&event)
	return event, err
}
