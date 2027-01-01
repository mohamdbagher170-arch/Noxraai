extends Node2D

const FLOOR_Y := 455.0
const PLAYER_SIZE := Vector2(34, 48)
const GRAVITY := 1500.0
const MOVE_SPEED := 310.0
const JUMP_SPEED := -650.0
const WORLD_END := 2800.0

var player := Vector2(110, FLOOR_Y - 48)
var velocity := Vector2.ZERO
var grounded := false
var won := false
var camera_x := 0.0
var obstacles := [
	Rect2(420, FLOOR_Y - 42, 52, 42),
	Rect2(720, FLOOR_Y - 75, 55, 75),
	Rect2(1040, FLOOR_Y - 38, 90, 38),
	Rect2(1390, FLOOR_Y - 92, 54, 92),
	Rect2(1770, FLOOR_Y - 48, 110, 48),
	Rect2(2150, FLOOR_Y - 72, 62, 72)
]
var left_button: Button
var right_button: Button
var jump_button: Button
var left_held := false
var right_held := false
var jump_queued := false

func _ready() -> void:
	_setup_controls()
	queue_redraw()

func _setup_controls() -> void:
	var layer := CanvasLayer.new()
	add_child(layer)
	var hud := Control.new()
	hud.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	layer.add_child(hud)
	left_button = _make_button(hud, "◀", Vector2(24, -100), Vector2(82, 76), "left")
	right_button = _make_button(hud, "▶", Vector2(116, -100), Vector2(82, 76), "right")
	jump_button = _make_button(hud, "JUMP", Vector2(-116, -100), Vector2(104, 76), "jump")
	var reset := Button.new()
	reset.text = "↻"
	reset.position = Vector2(18, 18)
	reset.size = Vector2(58, 48)
	reset.add_theme_font_size_override("font_size", 24)
	hud.add_child(reset)
	reset.pressed.connect(_restart)

func _make_button(parent: Control, caption: String, offset: Vector2, button_size: Vector2, kind: String) -> Button:
	var b := Button.new()
	b.text = caption
	b.size = button_size
	b.add_theme_font_size_override("font_size", 23)
	b.add_theme_color_override("font_color", Color.WHITE)
	b.add_theme_color_override("font_hover_color", Color.WHITE)
	b.add_theme_stylebox_override("normal", _button_style(Color(0.12, 0.18, 0.31, 0.88)))
	b.add_theme_stylebox_override("pressed", _button_style(Color(0.25, 0.45, 0.75, 0.95)))
	parent.add_child(b)
	if kind == "left":
		b.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_LEFT)
		b.position = Vector2(24, -100)
		b.button_down.connect(func(): left_held = true)
		b.button_up.connect(func(): left_held = false)
	elif kind == "right":
		b.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_LEFT)
		b.position = Vector2(116, -100)
		b.button_down.connect(func(): right_held = true)
		b.button_up.connect(func(): right_held = false)
	else:
		b.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_RIGHT)
		b.position = Vector2(-116, -100)
		b.button_down.connect(func(): jump_queued = true)
	return b

func _button_style(color: Color) -> StyleBoxFlat:
	var style := StyleBoxFlat.new()
	style.bg_color = color
	style.corner_radius_top_left = 16
	style.corner_radius_top_right = 16
	style.corner_radius_bottom_left = 16
	style.corner_radius_bottom_right = 16
	style.border_width_left = 2
	style.border_width_right = 2
	style.border_width_top = 2
	style.border_width_bottom = 2
	style.border_color = Color(0.42, 0.62, 0.95, 0.9)
	return style

func _physics_process(delta: float) -> void:
	if won:
		return
	var direction := Input.get_axis("ui_left", "ui_right")
	if left_held:
		direction = -1.0
	elif right_held:
		direction = 1.0
	if Input.is_action_just_pressed("ui_accept"):
		jump_queued = true
	velocity.x = direction * MOVE_SPEED
	velocity.y += GRAVITY * delta
	if (jump_queued or Input.is_action_just_pressed("ui_up")) and grounded:
		velocity.y = JUMP_SPEED
		grounded = false
	jump_queued = false
	var next := player + velocity * delta
	if next.y + PLAYER_SIZE.y >= FLOOR_Y:
		next.y = FLOOR_Y - PLAYER_SIZE.y
		velocity.y = 0
		grounded = true
	else:
		grounded = false
	var player_rect := Rect2(next, PLAYER_SIZE)
	for obstacle in obstacles:
		if player_rect.intersects(obstacle) and velocity.y >= 0 and player.y + PLAYER_SIZE.y <= obstacle.position.y + 10:
			next.y = obstacle.position.y - PLAYER_SIZE.y
			velocity.y = 0
			grounded = true
			player_rect.position = next
	player = next
	if player.x >= WORLD_END - 110:
		won = true
	camera_x = clamp(player.x - 300.0, 0.0, WORLD_END - 960.0)
	queue_redraw()

func _draw() -> void:
	var screen_w := 960.0
	for i in range(12):
		var x := float(i * 280) - fmod(camera_x * 0.28, 280.0)
		draw_circle(Vector2(x + 60, 120 + float((i * 37) % 95)), 70, Color(0.12, 0.19, 0.29, 0.45))
	draw_rect(Rect2(Vector2(-camera_x, FLOOR_Y), Vector2(WORLD_END, 120)), Color(0.09, 0.12, 0.19))
	draw_line(Vector2(0, FLOOR_Y), Vector2(screen_w, FLOOR_Y), Color(0.28, 0.85, 0.72), 5)
	for obstacle in obstacles:
		var r := Rect2(obstacle.position.x - camera_x, obstacle.position.y, obstacle.size.x, obstacle.size.y)
		draw_rect(r, Color(0.23, 0.29, 0.43))
		draw_rect(Rect2(r.position, Vector2(r.size.x, 7)), Color(0.32, 0.9, 0.76))
	var px := player.x - camera_x
	draw_rect(Rect2(Vector2(px, player.y), PLAYER_SIZE), Color(0.13, 0.15, 0.24))
	draw_rect(Rect2(Vector2(px + 5, player.y + 8), Vector2(24, 13)), Color(0.75, 0.18, 0.28))
	draw_rect(Rect2(Vector2(px + 22, player.y + 13), Vector2(5, 5)), Color(0.95, 0.85, 0.55))
	var finish_x := WORLD_END - camera_x - 70
	draw_line(Vector2(finish_x, FLOOR_Y), Vector2(finish_x, FLOOR_Y - 160), Color(0.9, 0.85, 0.45), 5)
	draw_rect(Rect2(Vector2(finish_x + 5, FLOOR_Y - 160), Vector2(70, 38)), Color(0.68, 0.16, 0.28))
	if won:
		draw_rect(Rect2(Vector2(210, 175), Vector2(540, 150)), Color(0.05, 0.08, 0.14, 0.95))
		draw_string(ThemeDB.fallback_font, Vector2(310, 260), "SHADOW REALM - LEVEL COMPLETE!", HORIZONTAL_ALIGNMENT_LEFT, -1, 28, Color(0.4, 1.0, 0.78))

func _restart() -> void:
	player = Vector2(110, FLOOR_Y - 48)
	velocity = Vector2.ZERO
	won = false
	camera_x = 0.0
	queue_redraw()
