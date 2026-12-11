package routes

import (
	"school-management/controllers"
	"school-management/middleware"

	"github.com/gin-gonic/gin"
)

func AuthRoutes(router *gin.Engine) {
	auth := router.Group("/api/auth")

	{
		auth.POST("/login", controllers.Login)
		auth.GET("/me", middleware.AuthMiddleware(), controllers.GetMe)
		auth.PUT("/profile", middleware.AuthMiddleware(), controllers.UpdateProfile)
		auth.POST("/change-password", middleware.AuthMiddleware(), controllers.ChangePassword)
	}
}
