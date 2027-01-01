from django.urls import path, include
from django.conf.urls.static import static
from . import views
from django.conf import settings

app_name = "todos"
urlpatterns = [
    # Homepage
    path('', views.index, name="index"),
    path('imprint/', views.imprint, {"lang": "en"}, name="imprint"),
    path('impressum/', views.imprint, {"lang": "de"}, name="impressum"),
    path('privacy/', views.privacy, {"lang": "en"}, name="privacy"),
    path('datenschutz/', views.privacy, {"lang": "de"}, name="datenschutz"),
    path('tos/', views.tos, {"lang": "en"}, name="tos"),
    path('nutzungsbedingungen/', views.tos, {"lang": "de"}, name="nutzungsbedingungen"),
    
    # Dashboard URLs
    path('dashboard/', views.dashboard, name="dashboard"),
    path('tutorial/', views.tutorial, name="tutorial"),
    path('settings/', views.settings, name="settings"), 
    path('profile/', views.profile, name="profile"),
    path('profile/<str:username>/', views.profile, name="profile"),

    # POST URLs
    path('createProfile/', views.createProfile, name="createProfile"),
    path('changeSettings/', views.changeSettings, name="changeSettings"),

    # OBS Source
    path('embed/<uuid:user_id>/<str:todo_list>/', views.embed, name="embed"),
    path('pomodoro/<uuid:user_id>/', views.pomodoro, name="pomodoro"),
]+static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)