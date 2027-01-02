import uuid, re
from django.db import models
from django.contrib.auth.models import User
from django.utils import timezone
from colorfield.fields import ColorField
from io import BytesIO
from django.core.files.base import ContentFile
from PIL import Image, ImageOps

def square_image(image_field, size=500, quality=85):
    img = Image.open(image_field)
    img = ImageOps.exif_transpose(img)

    squared = ImageOps.fit(img, (size,size), method=Image.Resampling.LANCZOS)

    if squared.mode in ("RGBA", "LA", "P"):
        background = Image.new("RGB", squared.size, (255,255,255))
        if squared.mode =="P":
            squared = squared.convert("RGBA")
        background.paste(squared, mask=squared.split()[-1] if "A" in squared.mode else None)
        squared = background
    elif squared.mode != "RGB":
        squared = squared.convert("RGB")

    buffer = BytesIO()
    squared.save(buffer, format="JPEG", quality=quality, optimize=True)
    buffer.seek(0)

    base_name = image_field.name.rsplit(".", 1)[0]
    return ContentFile(buffer.read(), name=f"{base_name}_square{size}px.jpg")

class StreamerProfile(models.Model):
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name='profile')
    twitch_username = models.CharField(max_length=100, unique=True)
    profile_picture = models.ImageField(upload_to="profile_picture/%Y-%m-%d/", blank=False, null=False,default='profile_picture/default.jpg')
    bio = models.CharField(max_length=200, blank=True, null=True)
    obs_token = models.UUIDField(default=uuid.uuid4, editable=False, unique=True)
    max_viewer_todos = models.IntegerField(default=3)
    time_to_archive = models.IntegerField(default=24) # Time an item is marked as done until it's automatically archived (in hours)
    active_theme = models.ForeignKey('ColorTheme', on_delete=models.SET_NULL, null=True, blank=True)
    
    active_streamer_list = models.ForeignKey(
        'TodoList', 
        on_delete=models.SET_NULL, 
        null=True, 
        blank=True, 
        related_name='active_for_streamer'
    )
    active_chat_list = models.ForeignKey(
        'TodoList', 
        on_delete=models.SET_NULL, 
        null=True, 
        blank=True, 
        related_name='active_for_chat'
    )

    def __str__(self):
        return self.twitch_username
    
    def save(self, *args, **kwargs):
        if self.profile_picture and not getattr(self.profile_picture, "_is_squared", False):
            if self._state.adding or self._has_new_avatar():
                squared_file = square_image(self.profile_picture, size=500)
                squared_file._is_squared = True
                self.profile_picture.save(squared_file.name, squared_file, save=False)
        super().save(*args, **kwargs)
    def _has_new_avatar(self):
        if not self.pk:
            return True
        try:
            old_pp = StreamerProfile.objects.get(pk=self.pk).profile_picture
            return bool(old_pp) and old_pp.name != self.profile_picture.name
        except StreamerProfile.DoesNotExist:
            return True


class TodoList(models.Model):
    streamer = models.ForeignKey(StreamerProfile, on_delete=models.CASCADE, related_name='custom_lists')
    name = models.CharField(max_length=100)
    safe_name = models.CharField(max_length=100, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return "".join(self.name.lower().split())

    # Returns all items that are pending or completed. Also the "entrypoint"-ish for the automatic archiving of items
    def active_items(self):
        cutoff = timezone.now()-timezone.timedelta(hours=self.streamer.time_to_archive)
        expired_items = self.items.filter(status="completed", completed_at__lte=cutoff)
        for item in expired_items:
            item.status = "archived"
            item.archived_at = timezone.now()
            item.save()

        return self.items.filter(status__in=["pending", "completed"])

    def save(self, *args, **kwargs):
        if not self.safe_name:
            self.safe_name = re.sub("[^0-9A-Za-z.-]", "-", self.name)
        super().save(*args, **kwargs)
        return
        


class TodoItem(models.Model):
    STATUS_CHOICES = [
        ('pending', 'Pending'),
        ('completed', 'Completed'),
        ('archived', 'Archived'),
    ]

    todo_list = models.ForeignKey(TodoList, on_delete=models.CASCADE, related_name='items')
    creator_name = models.CharField(max_length=100) 
    title = models.CharField(max_length=255)
    status = models.CharField(max_length=10, choices=STATUS_CHOICES, default='pending')
    chat_index = models.IntegerField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    archived_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['created_at']

    def save(self, *args, **kwargs):
        if not self.chat_index and self.status == 'pending':
            existing_indices = set(
                TodoItem.objects.filter(todo_list=self.todo_list)
                .exclude(pk=self.pk)
                .values_list("chat_index", flat=True)
            )
            chat_index = 1
            while chat_index in existing_indices:
                chat_index += 1
            self.chat_index = chat_index

        if not self.completed_at and self.status == 'completed':
            self.completed_at = timezone.now()

        super().save(*args, **kwargs)
        return self.chat_index

    def __str__(self):
        return f"[{self.todo_list.name}] {self.title}"

class ColorTheme(models.Model):
    STYLE_CHOICES = [
        ("compact","Compact"),
        ("relaxed", "Relaxed")
    ]

    name = models.CharField(max_length=100, default="", blank=True)
    public = models.BooleanField(default=False)
    streamer = models.ForeignKey(StreamerProfile, on_delete=models.CASCADE, related_name='themes')

    style = models.CharField(max_length=10, choices=STYLE_CHOICES, default='relaxed')

    header_gradient = models.BooleanField(default=True)
    header_grad_col1 = ColorField(format="hex")
    header_grad_col2 = ColorField(format="hex")
    header_title_col = ColorField(format="hex")

    counter_bg_col = ColorField(format="hex")
    counter_font_col = ColorField(format="hex")

    borders_col = ColorField(format="hex")

    item_bg_col = ColorField(format="hex")
    item_dec_col = ColorField(format="hex")
    item_index_font_col = ColorField(format="hex")
    item_author_font_col = ColorField(format="hex")
    item_title_font_col = ColorField(format="hex")
    item_strike_col = ColorField(format="hex")

    timer_bg_col = ColorField(format="hex")
    timer_timer_col = ColorField(format="hex")
    timer_session_col = ColorField(format="hex")
    timer_icons_col = ColorField(format="hex")

    def __str__(self):
        return f"(Public) {self.name}" if self.public else self.name