package models

import "time"

type ExamResponse struct {
	ID             uint    `gorm:"primaryKey" json:"id"`
	AttemptID      uint    `gorm:"not null;uniqueIndex:idx_exam_response_question" json:"attempt_id"`
	ExamQuestionID uint    `gorm:"not null;uniqueIndex:idx_exam_response_question" json:"question_id"`
	Answer         string  `gorm:"size:1;not null" json:"answer"`
	IsUnsure       bool    `gorm:"not null;default:false" json:"is_unsure"`
	IsCorrect      bool    `gorm:"not null;default:false" json:"is_correct"`
	Score          float64 `gorm:"not null;default:0" json:"score"`
	CreatedAt      time.Time
	UpdatedAt      time.Time
}
