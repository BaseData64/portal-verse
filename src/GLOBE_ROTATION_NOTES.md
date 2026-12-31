# Globe Mode — navegación completa entre polos y longitud

- La cámara conserva su pose frontal inicial de 90°: no orbita ni se inclina.
- La Tierra se puede explorar en horizontal por toda la longitud (360° de recorrido, con extremos equivalentes a ±180° desde la vista inicial).
- El movimiento vertical permite recorrer los 180° entre el Polo Norte (+90° de latitud) y el Polo Sur (−90° de latitud). La inclinación se limita a ±90°; no hay roll.
- Arrastrar horizontalmente cambia la longitud; arrastrar verticalmente cambia la latitud/orientación entre los polos.
- La inercia funciona independientemente en ambos ejes y se detiene al alcanzar los límites.
- La rueda y el pellizco controlan el zoom sobre el eje visual fijo de la cámara.
- Al seleccionar un proyecto, la Tierra se orienta en yaw y pitch para presentar su ubicación sin mover la cámara.
- Vista general devuelve ambos ángulos a cero y restablece el zoom.
- Flechas izquierda/derecha: longitud. Flechas arriba/abajo: navegación norte/sur. `+`/`-`: zoom. `Home`: vista general.
- Es una reproducción de interacción inspirada en Forecast Channel y News Channel; no lee sensores de Wii Remote.
