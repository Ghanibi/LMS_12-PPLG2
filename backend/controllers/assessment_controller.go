package controllers

import (
	"archive/zip"
	"bytes"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	"school-management/config"
	"school-management/models"
)

type importedQuestion struct {
	Text    string
	Options map[string]string
	Correct string
	Score   float64
	Penalty float64
}

var questionMarker = regexp.MustCompile(`(?i)^Q\s*\d+\s*>:\s*(.*)$`)

func docxParagraphs(data []byte) ([]string, error) {
	archive, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return nil, errors.New("file bukan DOCX yang valid")
	}
	var document *zip.File
	for _, file := range archive.File {
		if file.Name == "word/document.xml" {
			document = file
			break
		}
	}
	if document == nil {
		return nil, errors.New("dokumen tidak memiliki isi Word yang dapat dibaca")
	}
	stream, err := document.Open()
	if err != nil {
		return nil, errors.New("isi DOCX tidak dapat dibuka")
	}
	defer stream.Close()
	decoder := xml.NewDecoder(stream)
	paragraphs := []string{}
	var text strings.Builder
	inParagraph, inText := false, false
	for {
		token, tokenErr := decoder.Token()
		if tokenErr == io.EOF {
			break
		}
		if tokenErr != nil {
			return nil, errors.New("struktur DOCX tidak valid")
		}
		switch value := token.(type) {
		case xml.StartElement:
			if value.Name.Local == "p" {
				inParagraph = true
				text.Reset()
			}
			if inParagraph && value.Name.Local == "t" {
				inText = true
			}
			if inParagraph && value.Name.Local == "tab" {
				text.WriteByte(' ')
			}
		case xml.CharData:
			if inParagraph && inText {
				text.Write([]byte(value))
			}
		case xml.EndElement:
			if value.Name.Local == "t" {
				inText = false
			}
			if value.Name.Local == "p" && inParagraph {
				paragraphs = append(paragraphs, strings.TrimSpace(text.String()))
				inParagraph = false
				inText = false
			}
		}
	}
	return paragraphs, nil
}

func parseImportedQuestions(data []byte) ([]importedQuestion, error) {
	paragraphs, err := docxParagraphs(data)
	if err != nil {
		return nil, err
	}
	questions := []importedQuestion{}
	var current *importedQuestion
	optionNumber := 0
	flush := func() error {
		if current == nil {
			return nil
		}
		if strings.TrimSpace(current.Text) == "" || len(current.Options) < 2 || current.Correct == "" || current.Options[current.Correct] == "" {
			return fmt.Errorf("soal %d belum lengkap: perlu pertanyaan, minimal dua opsi, dan kunci K>:", len(questions)+1)
		}
		if current.Score <= 0 {
			current.Score = 1
		}
		questions = append(questions, *current)
		current = nil
		optionNumber = 0
		return nil
	}
	optionLetters := []string{"A", "B", "C", "D", "E"}
	for _, paragraph := range paragraphs {
		line := strings.TrimSpace(paragraph)
		if line == "" {
			continue
		}
		if match := questionMarker.FindStringSubmatch(line); match != nil {
			if err := flush(); err != nil {
				return nil, err
			}
			current = &importedQuestion{Text: strings.TrimSpace(match[1]), Options: map[string]string{}, Score: 1}
			continue
		}
		if current == nil {
			continue
		}
		marker, value, ok := strings.Cut(line, ">:")
		if !ok {
			continue
		}
		marker, value = strings.ToUpper(strings.TrimSpace(marker)), strings.TrimSpace(value)
		switch marker {
		case "A":
			if optionNumber >= len(optionLetters) {
				return nil, fmt.Errorf("soal %d memiliki lebih dari lima pilihan", len(questions)+1)
			}
			current.Options[optionLetters[optionNumber]] = value
			optionNumber++
		case "PT":
			number, parseErr := strconv.ParseFloat(strings.TrimSpace(value), 64)
			if parseErr != nil || number <= 0 {
				return nil, fmt.Errorf("nilai PT> pada soal %d harus lebih dari 0", len(questions)+1)
			}
			current.Score = number
		case "PF":
			number, parseErr := strconv.ParseFloat(strings.TrimSpace(value), 64)
			if parseErr != nil {
				return nil, fmt.Errorf("nilai PF> pada soal %d tidak valid", len(questions)+1)
			}
			current.Penalty = math.Abs(number)
		case "K":
			current.Correct = strings.ToUpper(value)
			if len(current.Correct) > 1 {
				current.Correct = string(current.Correct[0])
			}
		}
	}
	if err := flush(); err != nil {
		return nil, err
	}
	if len(questions) == 0 {
		return nil, errors.New("tidak ada soal ditemukan; gunakan format Q1>: untuk soal, A>: untuk tiap pilihan, dan K>: untuk kunci")
	}
	return questions, nil
}

func GetTeacherAssessments(c *gin.Context) {
	query := config.DB.Model(&models.Exam{}).Preload("ClassSubject").Preload("ClassSubject.Class").Preload("ClassSubject.Subject")
	if currentRole(c) == "TEACHER" {
		teacher, err := currentTeacher(c)
		if err != nil {
			c.JSON(http.StatusForbidden, gin.H{"error": "Data guru tidak ditemukan"})
			return
		}
		query = query.Where("teacher_id = ?", teacher.ID)
	}
	var exams []models.Exam
	if err := query.Order("created_at desc").Find(&exams).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Gagal mengambil daftar kuis dan ujian"})
		return
	}
	type item struct {
		ID             uint      `json:"id"`
		Title          string    `json:"title"`
		Type           string    `json:"type"`
		Description    string    `json:"description"`
		ClassSubjectID uint      `json:"class_subject_id"`
		ClassName      string    `json:"class_name"`
		SubjectName    string    `json:"subject_name"`
		Duration       int       `json:"duration"`
		StartTime      time.Time `json:"start_time"`
		EndTime        time.Time `json:"end_time"`
		MaxScore       float64   `json:"max_score"`
		IsPublished    bool      `json:"is_published"`
		QuestionCount  int64     `json:"question_count"`
	}
	result := make([]item, 0, len(exams))
	for _, exam := range exams {
		var count int64
		config.DB.Model(&models.ExamQuestion{}).Where("exam_id = ?", exam.ID).Count(&count)
		result = append(result, item{exam.ID, exam.Title, exam.Type, exam.Description, exam.ClassSubjectID, exam.ClassSubject.Class.Name, exam.ClassSubject.Subject.Name, exam.Duration, exam.StartTime, exam.EndTime, exam.MaxScore, exam.IsPublished, count})
	}
	c.JSON(http.StatusOK, gin.H{"data": result})
}

func ImportAssessmentDocx(c *gin.Context) {
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 15<<20)
	file, header, err := c.Request.FormFile("file")
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Pilih file soal DOCX"})
		return
	}
	defer file.Close()
	if header.Size > 10<<20 {
		c.JSON(http.StatusRequestEntityTooLarge, gin.H{"error": "Ukuran file maksimal 10 MB"})
		return
	}
	if !strings.EqualFold(filepath.Ext(header.Filename), ".docx") {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Format soal harus .docx"})
		return
	}
	data, err := io.ReadAll(io.LimitReader(file, 10<<20))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "File soal tidak dapat dibaca"})
		return
	}
	questions, err := parseImportedQuestions(data)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	classSubjectValues := c.Request.PostForm["class_subject_ids"]
	if len(classSubjectValues) == 0 && c.PostForm("class_subject_id") != "" {
		classSubjectValues = []string{c.PostForm("class_subject_id")}
	}
	if len(classSubjectValues) == 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Pilih kelas dan mata pelajaran"})
		return
	}
	classSubjectIDs := make([]uint, 0, len(classSubjectValues))
	seenClassSubjects := make(map[uint]bool, len(classSubjectValues))
	for _, value := range classSubjectValues {
		parsedID, parseErr := strconv.ParseUint(value, 10, 64)
		if parseErr != nil || parsedID == 0 || seenClassSubjects[uint(parsedID)] {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Pilihan kelas atau mata pelajaran tidak valid"})
			return
		}
		seenClassSubjects[uint(parsedID)] = true
		classSubjectIDs = append(classSubjectIDs, uint(parsedID))
	}
	teacherID := uint(0)
	if currentRole(c) == "TEACHER" {
		teacher, teacherErr := currentTeacher(c)
		if teacherErr != nil {
			c.JSON(http.StatusForbidden, gin.H{"error": "Anda tidak ditugaskan di kelas dan mapel ini"})
			return
		}
		teacherID = teacher.ID
		for _, classSubjectID := range classSubjectIDs {
			if !teacherOwnsClassSubject(teacher.ID, classSubjectID) {
				c.JSON(http.StatusForbidden, gin.H{"error": "Anda tidak ditugaskan di salah satu kelas dan mapel yang dipilih"})
				return
			}
		}
	} else {
		parsedTeacherID, _ := strconv.ParseUint(c.PostForm("teacher_id"), 10, 64)
		teacherID = uint(parsedTeacherID)
		if teacherID == 0 {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Pilih guru penanggung jawab"})
			return
		}
	}
	var classSubjects []models.ClassSubject
	if err := config.DB.Preload("Subject").Preload("Class").Where("id IN ?", classSubjectIDs).Find(&classSubjects).Error; err != nil || len(classSubjects) != len(classSubjectIDs) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Salah satu kelas atau mata pelajaran tidak ditemukan"})
		return
	}
	title := strings.TrimSpace(c.PostForm("title"))
	if title == "" || len(title) > 150 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Judul wajib diisi dan maksimal 150 karakter"})
		return
	}
	typeName := strings.ToUpper(strings.TrimSpace(c.PostForm("type")))
	if typeName != "QUIZ" && typeName != "EXAM" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Jenis harus QUIZ atau EXAM"})
		return
	}
	duration, parseErr := strconv.Atoi(c.PostForm("duration"))
	if parseErr != nil || duration < 1 || duration > 300 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Durasi harus antara 1 sampai 300 menit"})
		return
	}
	parseDate := func(value string) (time.Time, error) {
		if parsed, e := time.Parse(time.RFC3339, value); e == nil {
			return parsed, nil
		}
		return time.ParseInLocation("2006-01-02T15:04", value, time.Local)
	}
	startTime, startErr := parseDate(c.PostForm("start_time"))
	endTime, endErr := parseDate(c.PostForm("end_time"))
	if startErr != nil || endErr != nil || !endTime.After(startTime) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Waktu mulai dan akhir tidak valid"})
		return
	}
	maxScore := 0.0
	for _, question := range questions {
		maxScore += question.Score
	}
	created := make([]gin.H, 0, len(classSubjectIDs))
	err = config.DB.Transaction(func(tx *gorm.DB) error {
		for _, classSubjectID := range classSubjectIDs {
			exam := models.Exam{ClassSubjectID: classSubjectID, TeacherID: teacherID, Title: title, Type: typeName, Description: strings.TrimSpace(c.PostForm("description")), Duration: duration, StartTime: startTime, EndTime: endTime, MaxScore: maxScore, IsPublished: strings.EqualFold(c.PostForm("is_published"), "true")}
			if err := tx.Create(&exam).Error; err != nil {
				return err
			}
			rows := make([]models.ExamQuestion, 0, len(questions))
			for index, question := range questions {
				rows = append(rows, models.ExamQuestion{ExamID: exam.ID, Question: question.Text, QuestionType: "MULTIPLE_CHOICE", OptionA: question.Options["A"], OptionB: question.Options["B"], OptionC: question.Options["C"], OptionD: question.Options["D"], OptionE: question.Options["E"], CorrectAnswer: question.Correct, Score: question.Score, Penalty: question.Penalty, OrderNumber: index + 1})
			}
			if err := tx.CreateInBatches(&rows, 100).Error; err != nil {
				return err
			}
			classSubject := classSubjects[0]
			for _, candidate := range classSubjects {
				if candidate.ID == classSubjectID {
					classSubject = candidate
					break
				}
			}
			created = append(created, gin.H{"id": exam.ID, "title": exam.Title, "type": exam.Type, "class_name": classSubject.Class.Name, "subject_name": classSubject.Subject.Name, "question_count": len(questions), "max_score": exam.MaxScore, "is_published": exam.IsPublished})
		}
		return nil
	})
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Gagal menyimpan kuis/ujian"})
		return
	}
	c.JSON(http.StatusCreated, gin.H{"message": fmt.Sprintf("%d soal berhasil diimpor untuk %d kelas", len(questions), len(classSubjectIDs)), "data": created})
}

func SetAssessmentPublished(c *gin.Context) {
	var exam models.Exam
	if err := config.DB.First(&exam, c.Param("id")).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Kuis/ujian tidak ditemukan"})
		return
	}
	if currentRole(c) == "TEACHER" {
		teacher, err := currentTeacher(c)
		if err != nil || exam.TeacherID != teacher.ID {
			c.JSON(http.StatusForbidden, gin.H{"error": "Tidak berhak mengubah status publikasi"})
			return
		}
	}
	var input struct {
		IsPublished bool `json:"is_published"`
	}
	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Status publikasi tidak valid"})
		return
	}
	if err := config.DB.Model(&exam).Update("is_published", input.IsPublished).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Gagal mengubah status publikasi"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"data": gin.H{"id": exam.ID, "is_published": input.IsPublished}})
}

func DeleteAssessment(c *gin.Context) {
	var exam models.Exam
	if err := config.DB.First(&exam, c.Param("id")).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Kuis/ujian tidak ditemukan"})
		return
	}
	if currentRole(c) == "TEACHER" {
		teacher, err := currentTeacher(c)
		if err != nil || exam.TeacherID != teacher.ID {
			c.JSON(http.StatusForbidden, gin.H{"error": "Anda tidak berhak menghapus kuis/ujian ini"})
			return
		}
	}
	err := config.DB.Transaction(func(tx *gorm.DB) error {
		var attempts []models.ExamAttempt
		if err := tx.Where("exam_id = ?", exam.ID).Find(&attempts).Error; err != nil {
			return err
		}
		attemptIDs := make([]uint, 0, len(attempts))
		for _, attempt := range attempts {
			attemptIDs = append(attemptIDs, attempt.ID)
		}
		if len(attemptIDs) > 0 {
			if err := tx.Where("attempt_id IN ?", attemptIDs).Delete(&models.ExamResponse{}).Error; err != nil {
				return err
			}
		}
		if err := tx.Where("exam_id = ?", exam.ID).Delete(&models.ExamAnswer{}).Error; err != nil {
			return err
		}
		if err := tx.Where("exam_id = ?", exam.ID).Delete(&models.Grade{}).Error; err != nil {
			return err
		}
		if err := tx.Where("exam_id = ?", exam.ID).Delete(&models.ExamQuestion{}).Error; err != nil {
			return err
		}
		if err := tx.Where("exam_id = ?", exam.ID).Delete(&models.ExamAttempt{}).Error; err != nil {
			return err
		}
		return tx.Delete(&exam).Error
	})
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Gagal menghapus kuis/ujian dan data pengerjaannya"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "Kuis/ujian dan seluruh data pengerjaannya berhasil dihapus"})
}

type studentAssessmentSummary struct {
	ID            uint                `json:"id"`
	Title         string              `json:"title"`
	Type          string              `json:"type"`
	Description   string              `json:"description"`
	Subject       string              `json:"subject"`
	Teacher       string              `json:"teacher"`
	Duration      int                 `json:"duration"`
	StartTime     time.Time           `json:"start_time"`
	EndTime       time.Time           `json:"end_time"`
	MaxScore      float64             `json:"max_score"`
	QuestionCount int64               `json:"question_count"`
	Attempt       *models.ExamAttempt `json:"attempt,omitempty"`
}

func GetStudentAssessments(c *gin.Context) {
	student, err := currentStudent(c)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Data siswa tidak ditemukan"})
		return
	}
	typeName := strings.ToUpper(strings.TrimSpace(c.Query("type")))
	if typeName != "" && typeName != "QUIZ" && typeName != "EXAM" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Jenis penilaian tidak valid"})
		return
	}
	query := config.DB.Model(&models.Exam{}).Joins("JOIN class_subjects ON class_subjects.id = exams.class_subject_id").Where("class_subjects.class_id = ? AND exams.is_published = ?", student.ClassID, true)
	if typeName != "" {
		query = query.Where("exams.type = ?", typeName)
	}
	var exams []models.Exam
	if err := query.Preload("ClassSubject").Preload("ClassSubject.Subject").Preload("Teacher").Preload("Teacher.User").Order("exams.start_time asc").Find(&exams).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Gagal mengambil daftar kuis/ujian"})
		return
	}
	items := make([]studentAssessmentSummary, 0, len(exams))
	for _, exam := range exams {
		var count int64
		config.DB.Model(&models.ExamQuestion{}).Where("exam_id = ?", exam.ID).Count(&count)
		var attempt models.ExamAttempt
		attemptErr := config.DB.Where("exam_id = ? AND student_id = ?", exam.ID, student.ID).First(&attempt).Error
		var attemptPtr *models.ExamAttempt
		if attemptErr == nil {
			attemptPtr = &attempt
		}
		items = append(items, studentAssessmentSummary{ID: exam.ID, Title: exam.Title, Type: exam.Type, Description: exam.Description, Subject: exam.ClassSubject.Subject.Name, Teacher: exam.Teacher.User.Name, Duration: exam.Duration, StartTime: exam.StartTime, EndTime: exam.EndTime, MaxScore: exam.MaxScore, QuestionCount: count, Attempt: attemptPtr})
	}
	c.JSON(http.StatusOK, gin.H{"data": items})
}

func GetStudentAssessment(c *gin.Context) {
	student, err := currentStudent(c)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Data siswa tidak ditemukan"})
		return
	}
	var exam models.Exam
	if err := config.DB.Joins("JOIN class_subjects ON class_subjects.id = exams.class_subject_id").Where("exams.id = ? AND class_subjects.class_id = ? AND exams.is_published = ?", c.Param("id"), student.ClassID, true).Preload("ClassSubject").Preload("ClassSubject.Subject").First(&exam).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Kuis/ujian tidak ditemukan untuk kelasmu"})
		return
	}
	now := time.Now()
	if now.Before(exam.StartTime) {
		c.JSON(http.StatusForbidden, gin.H{"error": "Kuis/ujian belum dimulai"})
		return
	}
	var attempt models.ExamAttempt
	err = config.DB.Where("exam_id = ? AND student_id = ?", exam.ID, student.ID).First(&attempt).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		if now.After(exam.EndTime) {
			c.JSON(http.StatusGone, gin.H{"error": "Waktu pengerjaan kuis/ujian sudah berakhir"})
			return
		}
		attempt = models.ExamAttempt{ExamID: exam.ID, StudentID: student.ID, StartedAt: now, MaxScore: exam.MaxScore}
		if err = config.DB.Create(&attempt).Error; err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Gagal memulai pengerjaan"})
			return
		}
	} else if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Gagal membaca pengerjaan"})
		return
	}
	deadline := attempt.StartedAt.Add(time.Duration(exam.Duration) * time.Minute)
	if exam.EndTime.Before(deadline) {
		deadline = exam.EndTime
	}
	if attempt.SubmittedAt != nil {
		c.JSON(http.StatusOK, gin.H{"data": gin.H{"exam": studentExamJSON(exam), "attempt": attempt, "deadline": deadline, "questions": []any{}}})
		return
	}
	if now.After(exam.EndTime) {
		c.JSON(http.StatusGone, gin.H{"error": "Waktu pengerjaan kuis/ujian sudah berakhir"})
		return
	}
	if now.After(deadline) {
		c.JSON(http.StatusGone, gin.H{"error": "Waktu pengerjaan habis. Buka kembali halaman ini untuk melihat status jawaban."})
		return
	}
	var draftResponses []models.ExamResponse
	if err := config.DB.Where("attempt_id = ?", attempt.ID).Find(&draftResponses).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Gagal membaca jawaban tersimpan"})
		return
	}
	draftAnswers := map[uint]string{}
	draftUnsure := []uint{}
	for _, response := range draftResponses {
		if response.Answer != "" {
			draftAnswers[response.ExamQuestionID] = response.Answer
		}
		if response.IsUnsure {
			draftUnsure = append(draftUnsure, response.ExamQuestionID)
		}
	}
	var questions []models.ExamQuestion
	if err := config.DB.Where("exam_id = ?", exam.ID).Order("order_number asc").Find(&questions).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Gagal mengambil soal"})
		return
	}
	safeQuestions := make([]gin.H, 0, len(questions))
	for _, q := range questions {
		options := map[string]string{}
		for letter, value := range map[string]string{"A": q.OptionA, "B": q.OptionB, "C": q.OptionC, "D": q.OptionD, "E": q.OptionE} {
			if strings.TrimSpace(value) != "" {
				options[letter] = value
			}
		}
		safeQuestions = append(safeQuestions, gin.H{"id": q.ID, "question": q.Question, "options": options, "order": q.OrderNumber})
	}
	c.JSON(http.StatusOK, gin.H{"data": gin.H{"exam": studentExamJSON(exam), "attempt": attempt, "deadline": deadline, "questions": safeQuestions, "answers": draftAnswers, "unsure": draftUnsure}})
}

func studentExamJSON(exam models.Exam) gin.H {
	return gin.H{"id": exam.ID, "title": exam.Title, "type": exam.Type, "description": exam.Description, "subject": exam.ClassSubject.Subject.Name, "duration": exam.Duration, "start_time": exam.StartTime, "end_time": exam.EndTime, "max_score": exam.MaxScore}
}

func SaveStudentAssessmentDraft(c *gin.Context) {
	student, err := currentStudent(c)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Data siswa tidak ditemukan"})
		return
	}
	var exam models.Exam
	if err := config.DB.Joins("JOIN class_subjects ON class_subjects.id = exams.class_subject_id").Where("exams.id = ? AND class_subjects.class_id = ? AND exams.is_published = ?", c.Param("id"), student.ClassID, true).First(&exam).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Kuis/ujian tidak ditemukan untuk kelasmu"})
		return
	}
	var attempt models.ExamAttempt
	if err := config.DB.Where("exam_id = ? AND student_id = ?", exam.ID, student.ID).First(&attempt).Error; err != nil || attempt.SubmittedAt != nil {
		c.JSON(http.StatusConflict, gin.H{"error": "Sesi pengerjaan tidak aktif"})
		return
	}
	var input struct {
		CurrentQuestion int `json:"current_question"`
		Answers         []struct {
			QuestionID uint   `json:"question_id"`
			Answer     string `json:"answer"`
		} `json:"answers"`
		Unsure []uint `json:"unsure"`
	}
	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Format draft tidak valid"})
		return
	}
	var questions []models.ExamQuestion
	if err := config.DB.Where("exam_id = ?", exam.ID).Find(&questions).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Gagal membaca soal"})
		return
	}
	questionByID := make(map[uint]models.ExamQuestion, len(questions))
	for _, question := range questions {
		questionByID[question.ID] = question
	}
	answers := make(map[uint]string, len(input.Answers))
	for _, item := range input.Answers {
		question, ok := questionByID[item.QuestionID]
		letter := strings.ToUpper(strings.TrimSpace(item.Answer))
		if !ok || len(letter) != 1 || map[string]string{"A": question.OptionA, "B": question.OptionB, "C": question.OptionC, "D": question.OptionD, "E": question.OptionE}[letter] == "" {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Ada jawaban draft yang tidak valid"})
			return
		}
		answers[item.QuestionID] = letter
	}
	unsure := make(map[uint]bool, len(input.Unsure))
	for _, id := range input.Unsure {
		if _, ok := questionByID[id]; !ok {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Tanda ragu-ragu tidak valid"})
			return
		}
		unsure[id] = true
	}
	if input.CurrentQuestion < 0 {
		input.CurrentQuestion = 0
	}
	if len(questions) > 0 && input.CurrentQuestion >= len(questions) {
		input.CurrentQuestion = len(questions) - 1
	}
	rows := make([]models.ExamResponse, 0, len(answers)+len(unsure))
	for _, question := range questions {
		answer, hasAnswer := answers[question.ID]
		_, flagged := unsure[question.ID]
		if !hasAnswer && !flagged {
			continue
		}
		rows = append(rows, models.ExamResponse{AttemptID: attempt.ID, ExamQuestionID: question.ID, Answer: answer, IsUnsure: flagged})
	}
	err = config.DB.Transaction(func(tx *gorm.DB) error {
		if err := tx.Where("attempt_id = ?", attempt.ID).Delete(&models.ExamResponse{}).Error; err != nil {
			return err
		}
		if len(rows) > 0 {
			if err := tx.CreateInBatches(&rows, 100).Error; err != nil {
				return err
			}
		}
		attempt.CurrentQuestion = input.CurrentQuestion
		return tx.Save(&attempt).Error
	})
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Draft gagal disimpan"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "Progres tersimpan"})
}

func SubmitStudentAssessment(c *gin.Context) {
	student, err := currentStudent(c)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Data siswa tidak ditemukan"})
		return
	}
	var exam models.Exam
	if err := config.DB.Joins("JOIN class_subjects ON class_subjects.id = exams.class_subject_id").Where("exams.id = ? AND class_subjects.class_id = ? AND exams.is_published = ?", c.Param("id"), student.ClassID, true).Preload("ClassSubject").First(&exam).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Kuis/ujian tidak ditemukan untuk kelasmu"})
		return
	}
	var attempt models.ExamAttempt
	if err := config.DB.Where("exam_id = ? AND student_id = ?", exam.ID, student.ID).First(&attempt).Error; err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Mulai kuis/ujian sebelum mengirim jawaban"})
		return
	}
	if attempt.SubmittedAt != nil {
		c.JSON(http.StatusConflict, gin.H{"error": "Jawaban sudah dikirim dan tidak dapat diubah"})
		return
	}
	now := time.Now()
	deadline := attempt.StartedAt.Add(time.Duration(exam.Duration) * time.Minute)
	if exam.EndTime.Before(deadline) {
		deadline = exam.EndTime
	}
	var input struct {
		AutoSubmit bool   `json:"auto_submit"`
		Unsure     []uint `json:"unsure"`
		Answers    []struct {
			QuestionID uint   `json:"question_id"`
			Answer     string `json:"answer"`
		} `json:"answers"`
	}
	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Format jawaban tidak valid"})
		return
	}
	if !input.AutoSubmit && len(input.Unsure) > 0 {
		c.JSON(http.StatusConflict, gin.H{"error": "Masih ada yang ragu ragu nih.., cek lagi yaa!"})
		return
	}
	if now.After(deadline) && (!input.AutoSubmit || now.After(deadline.Add(30*time.Second))) {
		c.JSON(http.StatusGone, gin.H{"error": "Waktu pengerjaan sudah habis"})
		return
	}
	var questions []models.ExamQuestion
	if err := config.DB.Where("exam_id = ?", exam.ID).Find(&questions).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Gagal membaca soal"})
		return
	}
	byID := make(map[uint]models.ExamQuestion, len(questions))
	for _, q := range questions {
		byID[q.ID] = q
	}
	seen := map[uint]bool{}
	responses := make([]models.ExamResponse, 0, len(input.Answers))
	score := 0.0
	for _, answer := range input.Answers {
		question, ok := byID[answer.QuestionID]
		letter := strings.ToUpper(strings.TrimSpace(answer.Answer))
		if !ok || seen[answer.QuestionID] || len(letter) != 1 {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Ada jawaban yang tidak valid atau duplikat"})
			return
		}
		seen[answer.QuestionID] = true
		options := map[string]string{"A": question.OptionA, "B": question.OptionB, "C": question.OptionC, "D": question.OptionD, "E": question.OptionE}
		if options[letter] == "" {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Pilihan jawaban tidak valid"})
			return
		}
		correct := letter == strings.ToUpper(question.CorrectAnswer)
		earned := 0.0
		if correct {
			earned = question.Score
		} else if question.Penalty > 0 {
			earned = -question.Penalty
		}
		score += earned
		responses = append(responses, models.ExamResponse{AttemptID: attempt.ID, ExamQuestionID: question.ID, Answer: letter, IsCorrect: correct, Score: earned})
	}
	if !input.AutoSubmit && len(seen) < len(questions) {
		c.JSON(http.StatusConflict, gin.H{"error": "Masih ada yang belum di jawab nih.., cek lagi yaa!"})
		return
	}
	submitted := time.Now()
	attempt.Score = score
	attempt.MaxScore = exam.MaxScore
	attempt.SubmittedAt = &submitted
	err = config.DB.Transaction(func(tx *gorm.DB) error {
		if err := tx.Where("attempt_id = ?", attempt.ID).Delete(&models.ExamResponse{}).Error; err != nil {
			return err
		}
		if len(responses) > 0 {
			if err := tx.CreateInBatches(&responses, 100).Error; err != nil {
				return err
			}
		}
		if err := tx.Save(&attempt).Error; err != nil {
			return err
		}
		var existing models.Grade
		findErr := tx.Where("student_id = ? AND exam_id = ?", student.ID, exam.ID).First(&existing).Error
		examID := exam.ID
		grade := models.Grade{StudentID: student.ID, SubjectID: exam.ClassSubject.SubjectID, TeacherID: exam.TeacherID, ExamID: &examID, Score: score, Notes: "Nilai otomatis dari kuis/ujian online"}
		if errors.Is(findErr, gorm.ErrRecordNotFound) {
			return tx.Create(&grade).Error
		}
		if findErr != nil {
			return findErr
		}
		existing.Score = score
		existing.Notes = grade.Notes
		return tx.Save(&existing).Error
	})
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Jawaban gagal disimpan"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "Jawaban berhasil dikirim", "data": gin.H{"score": score, "max_score": exam.MaxScore, "submitted_at": submitted}})
}
