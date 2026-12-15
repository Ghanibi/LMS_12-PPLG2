package controllers

import (
	"encoding/csv"
	"fmt"
	"io"
	"net/http"
	"net/mail"
	"strings"
	"unicode/utf8"

	"github.com/gin-gonic/gin"
	"golang.org/x/crypto/bcrypt"
	"school-management/config"
	"school-management/models"
)

type studentImportRow struct {
	Name, Email, Password, NIS, NISN, ClassName, Gender, Phone, Address string
	ClassID                                                             uint
}

// ImportStudentsCSV validates the whole CSV first, then creates every account
// in one transaction so a bad row never leaves a partial class roster.
func ImportStudentsCSV(c *gin.Context) {
	file, fileHeader, err := c.Request.FormFile("file")
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Pilih file CSV untuk diimpor"})
		return
	}
	defer file.Close()
	if fileHeader.Size > 5<<20 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Ukuran CSV maksimal 5 MB"})
		return
	}

	reader := csv.NewReader(io.LimitReader(file, 5<<20))
	reader.FieldsPerRecord = -1
	records, err := reader.ReadAll()
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "CSV tidak dapat dibaca: " + err.Error()})
		return
	}
	if len(records) < 2 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "CSV harus berisi header dan minimal satu data siswa"})
		return
	}
	if len(records) > 501 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Maksimal 500 siswa per impor"})
		return
	}

	columns := map[string]int{}
	for i, header := range records[0] {
		key := strings.ToLower(strings.TrimSpace(strings.TrimPrefix(header, "\ufeff")))
		columns[key] = i
	}
	for _, key := range []string{"nama", "email", "password", "nis", "nisn", "kelas"} {
		if _, ok := columns[key]; !ok {
			c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("Kolom wajib '%s' tidak ditemukan", key)})
			return
		}
	}
	value := func(row []string, key string) string {
		i, ok := columns[key]
		if !ok || i >= len(row) {
			return ""
		}
		return strings.TrimSpace(row[i])
	}

	var classes []models.Class
	if err := config.DB.Find(&classes).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Gagal memuat daftar kelas"})
		return
	}
	classIDs := make(map[string]uint, len(classes))
	for _, class := range classes {
		classIDs[strings.ToLower(strings.TrimSpace(class.Name))] = class.ID
	}

	rows := make([]studentImportRow, 0, len(records)-1)
	emailsInFile, nissesInFile, nisnsInFile := map[string]bool{}, map[string]bool{}, map[string]bool{}
	for index, raw := range records[1:] {
		line := index + 2
		if len(raw) == 1 && strings.TrimSpace(raw[0]) == "" {
			continue
		}
		item := studentImportRow{
			Name: value(raw, "nama"), Email: value(raw, "email"), Password: value(raw, "password"),
			NIS: value(raw, "nis"), NISN: value(raw, "nisn"), ClassName: value(raw, "kelas"), Gender: value(raw, "jenis_kelamin"),
			Phone: value(raw, "no_hp"), Address: value(raw, "alamat"),
		}
		if item.Name == "" || item.Email == "" || item.Password == "" || item.NIS == "" || item.NISN == "" || item.ClassName == "" {
			c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("Baris %d: nama, email, password, nis, nisn, dan kelas wajib diisi", line)})
			return
		}
		parsedEmail, emailErr := mail.ParseAddress(item.Email)
		if emailErr != nil || !strings.EqualFold(parsedEmail.Address, item.Email) {
			c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("Baris %d: format email tidak valid", line)})
			return
		}
		if len(item.Password) < 6 {
			c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("Baris %d: password minimal 6 karakter", line)})
			return
		}
		if len(item.Password) > 72 {
			c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("Baris %d: password maksimal 72 byte", line)})
			return
		}
		limits := map[string]int{"nama": 100, "email": 150, "nis": 30, "nisn": 30, "no_hp": 20, "alamat": 255}
		fields := map[string]string{"nama": item.Name, "email": item.Email, "nis": item.NIS, "nisn": item.NISN, "no_hp": item.Phone, "alamat": item.Address}
		for key, field := range fields {
			if utf8.RuneCountInString(field) > limits[key] {
				c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("Baris %d: kolom %s terlalu panjang (maksimal %d karakter)", line, key, limits[key])})
				return
			}
		}
		if item.Gender != "" && !strings.EqualFold(item.Gender, "Laki-laki") && !strings.EqualFold(item.Gender, "Perempuan") {
			c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("Baris %d: jenis_kelamin harus Laki-laki atau Perempuan", line)})
			return
		}
		if strings.EqualFold(item.Gender, "Laki-laki") {
			item.Gender = "Laki-laki"
		}
		if strings.EqualFold(item.Gender, "Perempuan") {
			item.Gender = "Perempuan"
		}
		item.ClassID = classIDs[strings.ToLower(item.ClassName)]
		if item.ClassID == 0 {
			c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("Baris %d: kelas '%s' tidak ditemukan. Isi kolom kelas dengan nama kelas yang terdaftar.", line, item.ClassName)})
			return
		}
		emailKey, nisKey, nisnKey := strings.ToLower(item.Email), strings.ToLower(item.NIS), strings.ToLower(item.NISN)
		if emailsInFile[emailKey] {
			c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("Baris %d: email duplikat (%s)", line, item.Email)})
			return
		}
		if nissesInFile[nisKey] {
			c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("Baris %d: NIS duplikat (%s)", line, item.NIS)})
			return
		}
		if nisnsInFile[nisnKey] {
			c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("Baris %d: NISN duplikat (%s)", line, item.NISN)})
			return
		}
		emailsInFile[emailKey], nissesInFile[nisKey], nisnsInFile[nisnKey] = true, true, true
		rows = append(rows, item)
	}
	if len(rows) == 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Tidak ada baris data siswa yang dapat diimpor"})
		return
	}

	var existingEmails, existingNISNs, existingNIS []string
	if err := config.DB.Model(&models.User{}).Pluck("email", &existingEmails).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Gagal memeriksa email siswa"})
		return
	}
	if err := config.DB.Model(&models.Student{}).Pluck("nisn", &existingNISNs).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Gagal memeriksa NISN siswa"})
		return
	}
	if err := config.DB.Model(&models.Student{}).Pluck("nis", &existingNIS).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Gagal memeriksa NIS siswa"})
		return
	}
	usedEmails, usedNIS, usedNISNs := map[string]bool{}, map[string]bool{}, map[string]bool{}
	for _, value := range existingEmails {
		usedEmails[strings.ToLower(value)] = true
	}
	for _, value := range existingNISNs {
		usedNISNs[strings.ToLower(value)] = true
	}
	for _, value := range existingNIS {
		usedNIS[strings.ToLower(value)] = true
	}
	for _, item := range rows {
		if usedEmails[strings.ToLower(item.Email)] {
			c.JSON(http.StatusConflict, gin.H{"error": "Email sudah digunakan: " + item.Email})
			return
		}
		if usedNIS[strings.ToLower(item.NIS)] {
			c.JSON(http.StatusConflict, gin.H{"error": "NIS sudah terdaftar: " + item.NIS})
			return
		}
		if usedNISNs[strings.ToLower(item.NISN)] {
			c.JSON(http.StatusConflict, gin.H{"error": "NISN sudah terdaftar: " + item.NISN})
			return
		}
	}

	tx := config.DB.Begin()
	if tx.Error != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Tidak dapat memulai impor"})
		return
	}
	for _, item := range rows {
		hash, hashErr := bcrypt.GenerateFromPassword([]byte(item.Password), bcrypt.DefaultCost)
		if hashErr != nil {
			tx.Rollback()
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Gagal mengenkripsi password akun siswa"})
			return
		}
		user := models.User{Name: item.Name, Email: item.Email, Password: string(hash), Role: "STUDENT"}
		if err := tx.Create(&user).Error; err != nil {
			tx.Rollback()
			c.JSON(http.StatusConflict, gin.H{"error": "Impor dibatalkan karena akun gagal dibuat: " + err.Error()})
			return
		}
		gender := item.Gender
		if gender == "" {
			gender = "Laki-laki"
		}
		student := models.Student{UserID: user.ID, NIS: item.NIS, NISN: item.NISN, Gender: gender, ClassID: item.ClassID, Phone: item.Phone, Address: item.Address}
		if err := tx.Create(&student).Error; err != nil {
			tx.Rollback()
			c.JSON(http.StatusConflict, gin.H{"error": "Impor dibatalkan karena data siswa gagal dibuat: " + err.Error()})
			return
		}
	}
	if err := tx.Commit().Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Impor gagal disimpan: " + err.Error()})
		return
	}
	c.JSON(http.StatusCreated, gin.H{"message": fmt.Sprintf("%d akun siswa berhasil diimpor", len(rows)), "imported": len(rows)})
}
