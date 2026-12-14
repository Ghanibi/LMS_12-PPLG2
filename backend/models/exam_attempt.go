package models

import "time"

type ExamAttempt struct {
	ID              uint       `gorm:"primaryKey" json:"id"`
	ExamID          uint       `gorm:"not null;uniqueIndex:idx_exam_attempt_student" json:"exam_id"`
	StudentID       uint       `gorm:"not null;uniqueIndex:idx_exam_attempt_student" json:"student_id"`
	StartedAt       time.Time  `json:"started_at"`
	CurrentQuestion int        `gorm:"not null;default:0" json:"current_question"`
	SubmittedAt     *time.Time `json:"submitted_at,omitempty"`
	Score           float64    `gorm:"not null;default:0" json:"score"`
	MaxScore        float64    `gorm:"not null;default:0" json:"max_score"`
	CreatedAt       time.Time  `json:"created_at"`
	UpdatedAt       time.Time  `json:"updated_at"`
}
