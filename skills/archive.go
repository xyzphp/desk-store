// Package skills distributes the standalone app-development skill with the store website.
package skills

import (
	"archive/zip"
	"bytes"
	"embed"
	"io/fs"
	"time"
)

//go:embed desk-store-app-dev
var source embed.FS

// DeveloperArchive packages the maintained skill with stable file order and metadata.
func DeveloperArchive() ([]byte, error) {
	var buffer bytes.Buffer
	archive := zip.NewWriter(&buffer)
	err := fs.WalkDir(source, "desk-store-app-dev", func(name string, entry fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if entry.IsDir() {
			return nil
		}
		content, err := source.ReadFile(name)
		if err != nil {
			return err
		}
		header := &zip.FileHeader{Name: name, Method: zip.Deflate}
		header.SetMode(0o644)
		header.SetModTime(time.Date(1980, 1, 1, 0, 0, 0, 0, time.UTC))
		file, err := archive.CreateHeader(header)
		if err != nil {
			return err
		}
		_, err = file.Write(content)
		return err
	})
	if err != nil {
		return nil, err
	}
	if err := archive.Close(); err != nil {
		return nil, err
	}
	return buffer.Bytes(), nil
}
