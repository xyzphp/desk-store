// 应用源码不属于命令行工具所在的模块：有了这个文件，go install 安装 appcheck 时
// 不会下载 apps/ 里的源码和图片。各应用的后端仍使用自己的 go.mod。
module github.com/xyzphp/desk-store/apps

go 1.27.3
