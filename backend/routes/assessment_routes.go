package routes

import (
	"github.com/gin-gonic/gin"
	"school-management/controllers"
	"school-management/middleware"
)

func AssessmentRoutes(router *gin.Engine) {
	group := router.Group("/api/assessments")
	group.Use(middleware.AuthMiddleware(), middleware.RoleMiddleware("ADMIN", "TEACHER"))
	group.GET("", controllers.GetTeacherAssessments)
	group.POST("/import", controllers.ImportAssessmentDocx)
	group.PATCH("/:id/publish", controllers.SetAssessmentPublished)
	group.DELETE("/:id", controllers.DeleteAssessment)
}
