package routes

import (
	"github.com/gin-gonic/gin"
	"school-management/controllers"
	"school-management/middleware"
)

func StudentPortalRoutes(router *gin.Engine) {
	portal := router.Group("/api/student/me")
	portal.Use(middleware.AuthMiddleware())
	portal.Use(middleware.RoleMiddleware("STUDENT", "SISWA"))
	portal.GET("/learning", controllers.GetStudentLearning)
	portal.POST("/submissions/:assignmentID", controllers.SubmitStudentAssignment)
	portal.GET("/assessments", controllers.GetStudentAssessments)
	portal.GET("/assessments/:id", controllers.GetStudentAssessment)
	portal.PUT("/assessments/:id/draft", controllers.SaveStudentAssessmentDraft)
	portal.POST("/assessments/:id/submit", controllers.SubmitStudentAssessment)

	files := router.Group("/api/student/me/submissions/files")
	files.Use(middleware.AuthMiddleware())
	files.Use(middleware.RoleMiddleware("STUDENT", "SISWA", "TEACHER"))
	files.GET("/:fileName", controllers.GetStudentSubmissionFile)
}
