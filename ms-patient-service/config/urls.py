from django.contrib import admin
from django.urls import path, include

from rest_framework_simplejwt.views import (
    TokenObtainPairView,
    TokenRefreshView,
)

from patients.comptes import InscriptionPatientView

from drf_spectacular.views import (
    SpectacularAPIView,
    SpectacularSwaggerView,
)

urlpatterns = [
    path("admin/", admin.site.urls),

    path("api/", include("patients.urls")),

    # Métriques Prometheus : GET /metrics (port 8000 non publié, la passerelle ne le route pas)
    path("", include("django_prometheus.urls")),

    # JWT (claims role et patientId : SIMPLE_JWT["TOKEN_OBTAIN_SERIALIZER"])
    path("api/auth/token/", TokenObtainPairView.as_view()),
    # Inscription publique d'un patient (passerelle : POST /auth/register/patient)
    path("api/auth/register/patient/", InscriptionPatientView.as_view()),
    path("api/auth/token/refresh/", TokenRefreshView.as_view()),

    # Documentation
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path(
        "api/docs/",
        SpectacularSwaggerView.as_view(url_name="schema"),
        name="swagger-ui",
    ),
]