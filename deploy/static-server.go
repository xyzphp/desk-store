package main

import (
	"flag"
	"fmt"
	"io/fs"
	"log"
	"mime"
	"net/http"
	"os"
	"path"
	"strings"
	"time"
)

// indexedFiles prevents directory listings while allowing directory index pages.
type indexedFiles struct {
	files fs.FS
}

func (files indexedFiles) Open(name string) (fs.File, error) {
	file, err := files.files.Open(name)
	if err != nil {
		return nil, err
	}
	info, err := file.Stat()
	if err != nil {
		file.Close()
		return nil, err
	}
	if info.IsDir() {
		index, err := fs.Stat(files.files, path.Join(name, "index.html"))
		if err != nil || !index.Mode().IsRegular() {
			file.Close()
			return nil, &fs.PathError{Op: "open", Path: name, Err: fs.ErrNotExist}
		}
	}
	return file, nil
}

func staticHandler(files fs.FS) http.Handler {
	staticFiles := http.FileServerFS(indexedFiles{files: files})
	return http.HandlerFunc(func(response http.ResponseWriter, request *http.Request) {
		response.Header().Set("Cache-Control", "private, no-cache")
		response.Header().Set("X-Content-Type-Options", "nosniff")
		if request.Method != http.MethodGet && request.Method != http.MethodHead {
			response.Header().Set("Allow", "GET, HEAD")
			http.Error(response, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		for _, segment := range strings.Split(request.URL.Path, "/") {
			if strings.HasPrefix(segment, ".") {
				http.NotFound(response, request)
				return
			}
		}
		if request.URL.Path == "/healthz" {
			response.Header().Set("Content-Type", "text/plain; charset=utf-8")
			response.Header().Set("Content-Length", "3")
			if request.Method == http.MethodGet {
				fmt.Fprint(response, "ok\n")
			}
			return
		}
		staticFiles.ServeHTTP(response, request)
	})
}

func checkHealth() error {
	client := http.Client{
		Timeout:   2 * time.Second,
		Transport: &http.Transport{Proxy: nil},
	}
	response, err := client.Get("http://127.0.0.1:8080/healthz")
	if err != nil {
		return err
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return fmt.Errorf("health check returned HTTP %d", response.StatusCode)
	}
	return nil
}

func main() {
	healthcheck := flag.Bool("healthcheck", false, "check the local static service")
	flag.Parse()
	if *healthcheck {
		if err := checkHealth(); err != nil {
			log.Fatal(err)
		}
		return
	}

	for extension, contentType := range map[string]string{
		".html": "text/html; charset=utf-8",
		".css":  "text/css; charset=utf-8",
		".js":   "application/javascript",
		".webp": "image/webp",
		".mp4":  "video/mp4",
	} {
		if err := mime.AddExtensionType(extension, contentType); err != nil {
			log.Fatal(err)
		}
	}

	root, err := os.OpenRoot("/srv/site")
	if err != nil {
		log.Fatal(err)
	}
	defer root.Close()

	server := http.Server{
		Addr:              ":8080",
		Handler:           staticHandler(root.FS()),
		ReadHeaderTimeout: 5 * time.Second,
		IdleTimeout:       60 * time.Second,
	}
	log.Fatal(server.ListenAndServe())
}
