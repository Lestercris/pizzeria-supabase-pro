// ============================================================
// Mensajes de contacto y respuestas a reseñas · Panel admin
// Archivo independiente: inyecta su sección y su modal.
// ============================================================

(function () {
  'use strict';

  if (typeof fetchSupabase === 'undefined' || typeof AuthGuard === 'undefined') return;

  let mensajesGlobal = [];
  let resenasGlobal = [];
  let intervaloMensajes = null;
  let cargandoMensajes = false;
  let firmaMensajes = '';
  let clienteRealtime = null;
  let canalMensajes = null;

  /* ---------- Botón lateral ---------- */
  const sidebar = document.getElementById('sidebar');
  if (sidebar) {
    const boton = document.createElement('button');
    boton.type = 'button';
    boton.className = 'admin-only';
    boton.id = 'btn-mensajes';
    boton.style.display = 'none';
    boton.textContent = '📨 Mensajes';
    boton.addEventListener('click', mostrarMensajes);

    const salir = sidebar.querySelector('.logout');
    sidebar.insertBefore(boton, salir || null);
  }

  /* ---------- Sección de mensajes ---------- */
  const mainPanel = document.getElementById('main-panel');
  if (mainPanel) {
    const seccion = document.createElement('div');
    seccion.id = 'seccion-mensajes';
    seccion.style.display = 'none';
    seccion.innerHTML =
      '<div class="seccion-card">' +
        '<div class="mensajes-cabecera">' +
          '<div>' +
            '<h2>Mensajes de contacto</h2>' +
            '<p>Preguntas recibidas desde el formulario de la web. Se actualiza al instante y, como respaldo, cada 15 segundos. La respuesta se guarda aquí y se abre tu correo; tendrás que pulsar Enviar en tu aplicación.</p>' +
          '</div>' +
          '<button type="button" class="btn" id="btn-refrescar-mensajes" style="width:auto; background:#3498db;">🔄 Actualizar</button>' +
        '</div>' +
        '<div id="lista-mensajes"><p class="admin-contacto-vacio">Cargando mensajes...</p></div>' +
      '</div>';

    const referencia = document.getElementById('seccion-pedidos');
    if (referencia && referencia.parentNode) {
      referencia.parentNode.insertBefore(seccion, referencia.nextSibling);
    } else {
      mainPanel.appendChild(seccion);
    }

    const refrescar = document.getElementById('btn-refrescar-mensajes');
    if (refrescar) refrescar.addEventListener('click', function () { cargarMensajes(false); });
  }

  /* ---------- Modal de respuesta ---------- */
  const modal = document.createElement('div');
  modal.className = 'modal';
  modal.id = 'modal-respuesta-contacto';
  modal.style.display = 'none';
  modal.innerHTML =
    '<div class="modal-content">' +
      '<h2 id="respuesta-titulo" style="margin-bottom: 18px; color: var(--primary);">Responder</h2>' +
      '<input type="hidden" id="respuesta-tipo">' +
      '<input type="hidden" id="respuesta-id">' +
      '<label>Respuesta</label>' +
      '<textarea id="respuesta-texto" rows="7" maxlength="3000"></textarea>' +
      '<p class="respuesta-aviso">La respuesta se guarda en el panel y se abre tu aplicación de correo. El cliente no recibe nada hasta que pulses <strong>Enviar</strong> allí. Si usas Gmail, cancela el cuadro de Windows y pulsa <strong>Abrir en Gmail</strong> en la ficha del mensaje.</p>' +
      '<div class="modal-acciones">' +
        '<button type="button" class="btn" id="respuesta-cancelar" style="width:auto; background:#95a5a6;">Cancelar</button>' +
        '<button type="button" class="btn btn-success" id="respuesta-guardar" style="width:auto;">Guardar</button>' +
      '</div>' +
    '</div>';
  document.body.appendChild(modal);

  const campoTexto = document.getElementById('respuesta-texto');
  const botonGuardar = document.getElementById('respuesta-guardar');
  document.getElementById('respuesta-cancelar').addEventListener('click', cerrarModalRespuesta);
  botonGuardar.addEventListener('click', guardarRespuesta);
  modal.addEventListener('click', function (evento) {
    if (evento.target === modal) cerrarModalRespuesta();
  });

  /* ---------- Utilidades ---------- */
  function fechaCorta(valor) {
    if (!valor) return '';
    const fecha = new Date(valor);
    return isNaN(fecha.getTime()) ? '' : fecha.toLocaleString('es-ES');
  }

  function abrirModal(tipo, id, titulo, texto) {
    document.getElementById('respuesta-tipo').value = tipo;
    document.getElementById('respuesta-id').value = id;
    document.getElementById('respuesta-titulo').textContent = titulo;
    campoTexto.value = texto;
    botonGuardar.textContent = tipo === 'mensaje' ? 'Guardar y abrir email' : 'Guardar respuesta';
    modal.style.display = 'flex';
    setTimeout(function () { campoTexto.focus(); }, 50);
  }

  function cerrarModalRespuesta() {
    modal.style.display = 'none';
    campoTexto.value = '';
    document.getElementById('respuesta-id').value = '';
    document.getElementById('respuesta-tipo').value = '';
  }

  /* ---------- Navegación ---------- */
  function mostrarMensajes(evento) {
    ['productos', 'pedidos', 'slider', 'configuracion', 'usuarios', 'resenas', 'manual'].forEach(function (id) {
      const seccion = document.getElementById('seccion-' + id);
      if (seccion) seccion.style.display = 'none';
    });

    const seccionMensajes = document.getElementById('seccion-mensajes');
    if (seccionMensajes) seccionMensajes.style.display = 'block';

    document.querySelectorAll('.sidebar button').forEach(function (b) { b.classList.remove('active'); });
    if (evento && evento.currentTarget) evento.currentTarget.classList.add('active');

    const barra = document.getElementById('sidebar');
    if (barra) barra.classList.remove('open');

    if (typeof intervaloAutoRefresco !== 'undefined' && intervaloAutoRefresco) clearInterval(intervaloAutoRefresco);

    if (intervaloMensajes) clearInterval(intervaloMensajes);
    detenerRealtimeMensajes();
    iniciarRealtimeMensajes();
    cargarMensajes(false);
    intervaloMensajes = setInterval(function () {
      if (!document.hidden) cargarMensajes(true);
    }, 15000);
  }

  function iniciarRealtimeMensajes() {
    if (canalMensajes) return;
    if (typeof supabase === 'undefined' || !supabase || typeof supabase.createClient !== 'function') return;
    if (typeof SUPABASE_URL === 'undefined' || typeof SUPABASE_ANON_KEY === 'undefined') return;

    const sesion = AuthGuard.getSession();
    if (!sesion || !sesion.token) return;

    try {
      if (!clienteRealtime) {
        clienteRealtime = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
      }
      if (clienteRealtime.realtime && typeof clienteRealtime.realtime.setAuth === 'function') {
        clienteRealtime.realtime.setAuth(sesion.token);
      }

      canalMensajes = clienteRealtime
        .channel('admin-mensajes-contacto')
        .on('postgres_changes', {
          event: '*',
          schema: 'public',
          table: 'mensajes_contacto'
        }, function () {
          cargarMensajes(true);
        })
        .subscribe();
    } catch (error) {
      console.warn('Realtime de mensajes no disponible:', error);
      canalMensajes = null;
    }
  }

  function detenerRealtimeMensajes() {
    if (canalMensajes && clienteRealtime) {
      try { clienteRealtime.removeChannel(canalMensajes); } catch (error) { /* sin conexión */ }
    }
    canalMensajes = null;
  }

  // Al cambiar a otra sección, ocultar la de mensajes y parar su refresco.
  const mostrarOriginal = window.mostrarSeccion;
  if (typeof mostrarOriginal === 'function') {
    window.mostrarSeccion = function (id, evento) {
      if (id === 'mensajes') {
        mostrarMensajes(evento);
        return;
      }
      if (intervaloMensajes) { clearInterval(intervaloMensajes); intervaloMensajes = null; }
      detenerRealtimeMensajes();
      const seccionMensajes = document.getElementById('seccion-mensajes');
      if (seccionMensajes) seccionMensajes.style.display = 'none';
      return mostrarOriginal(id, evento);
    };
  }

  document.addEventListener('visibilitychange', function () {
    const seccionMensajes = document.getElementById('seccion-mensajes');
    if (!document.hidden && seccionMensajes && seccionMensajes.style.display === 'block') {
      iniciarRealtimeMensajes();
      cargarMensajes(true);
    }
  });

  /* ---------- Mensajes de contacto ---------- */
  async function cargarMensajes(silencioso) {
    if (cargandoMensajes) return;
    cargandoMensajes = true;

    const contenedor = document.getElementById('lista-mensajes');
    if (!silencioso && contenedor && !contenedor.querySelector('.mensaje-card')) {
      contenedor.innerHTML = '<p class="admin-contacto-vacio">Cargando mensajes...</p>';
    }

    try {
      const data = await fetchSupabase('/rest/v1/mensajes_contacto?select=*&order=fecha.desc');
      const firma = JSON.stringify(data || []);

      // Solo repintamos si ha entrado, cambiado o desaparecido un mensaje.
      if (firma !== firmaMensajes) {
        const scrollActual = window.scrollY;
        firmaMensajes = firma;
        mensajesGlobal = data || [];
        renderizarMensajes();
        if (silencioso) window.scrollTo(0, scrollActual);
      }
    } catch (error) {
      if (!silencioso) {
        if (contenedor) contenedor.innerHTML = '<p class="admin-contacto-vacio">No se pudieron cargar los mensajes. Comprueba que el SQL de contacto está ejecutado.</p>';
        mostrarAlerta('Error al cargar mensajes: ' + error.message, 'error');
      }
    } finally {
      cargandoMensajes = false;
    }
  }

  function renderizarMensajes() {
    const contenedor = document.getElementById('lista-mensajes');
    if (!contenedor) return;

    if (!mensajesGlobal.length) {
      contenedor.innerHTML = '<p class="admin-contacto-vacio">Todavía no hay mensajes.</p>';
      return;
    }

    contenedor.innerHTML = mensajesGlobal.map(function (m) {
      const estado = m.respondido ? 'respondido' : (m.leido ? 'leido' : 'nuevo');
      const estadoTexto = m.respondido ? 'Respondido' : (m.leido ? 'Leído' : 'Nuevo');
      const email = m.email ? '<a href="mailto:' + esc(m.email) + '">' + esc(m.email) + '</a>' : '';
      const telefono = m.telefono ? ' · ' + esc(m.telefono) : '';
      const cuerpoGmail = m.respuesta || ('Hola ' + m.nombre + ',\n\n');
      const gmailUrl = 'https://mail.google.com/mail/?view=cm&fs=1&to=' + encodeURIComponent(m.email || '') +
        '&su=' + encodeURIComponent('Re: ' + (m.asunto || 'Tu consulta')) +
        '&body=' + encodeURIComponent(cuerpoGmail);
      const respuesta = m.respuesta
        ? '<div class="mensaje-respuesta"><strong>Respuesta guardada</strong><p>' + esc(m.respuesta) + '</p></div>'
        : '';

      return '<article class="mensaje-card ' + estado + '">' +
        '<div class="mensaje-head">' +
          '<div>' +
            '<strong>' + esc(m.nombre) + '</strong>' +
            '<div class="mensaje-meta">' + email + telefono + ' · ' + fechaCorta(m.fecha) + '</div>' +
          '</div>' +
          '<span class="mensaje-estado ' + estado + '">' + estadoTexto + '</span>' +
        '</div>' +
        '<p class="mensaje-asunto">' + esc(m.asunto) + '</p>' +
        '<p class="mensaje-texto">' + esc(m.mensaje) + '</p>' +
        respuesta +
        '<div class="mensaje-acciones">' +
          (!m.leido ? '<button type="button" class="btn-msg-leer" onclick="marcarMensajeLeido(\'' + esc(String(m.id)) + '\')">Marcar leído</button>' : '') +
          '<button type="button" class="btn-msg-responder" onclick="abrirRespuestaMensaje(\'' + esc(String(m.id)) + '\')">Responder</button>' +
          '<a class="btn-msg-gmail" href="' + esc(gmailUrl) + '" target="_blank" rel="noopener noreferrer">Abrir en Gmail</a>' +
          '<button type="button" class="btn-msg-copiar" onclick="copiarEmailMensaje(\'' + esc(String(m.id)) + '\')">Copiar email</button>' +
          '<button type="button" class="btn-msg-eliminar" onclick="eliminarMensaje(\'' + esc(String(m.id)) + '\')">Eliminar</button>' +
        '</div>' +
      '</article>';
    }).join('');
  }

  function abrirRespuestaMensaje(id) {
    const mensaje = mensajesGlobal.find(function (m) { return String(m.id) === String(id); });
    if (!mensaje) return;
    const texto = mensaje.respuesta || ('Hola ' + mensaje.nombre + ',\n\n');
    abrirModal('mensaje', id, 'Responder a ' + mensaje.nombre, texto);
  }

  async function marcarMensajeLeido(id) {
    try {
      await fetchSupabase('/rest/v1/mensajes_contacto?id=eq.' + encodeURIComponent(id), {
        method: 'PATCH',
        body: JSON.stringify({ leido: true })
      });
      cargarMensajes();
    } catch (error) {
      mostrarAlerta('Error: ' + error.message, 'error');
    }
  }

  function eliminarMensaje(id) {
    confirmarAccion('Eliminar mensaje', '¿Borrar este mensaje definitivamente?', async function () {
      try {
        await fetchSupabase('/rest/v1/mensajes_contacto?id=eq.' + encodeURIComponent(id), { method: 'DELETE' });
        mostrarAlerta('Mensaje eliminado.');
        cargarMensajes();
      } catch (error) {
        mostrarAlerta('Error: ' + error.message, 'error');
      }
    });
  }

  function mostrarEmailParaCopiar(email) {
    let modal = document.getElementById('modal-copiar-email');
    if (!modal) {
      modal = document.createElement('div');
      modal.className = 'modal';
      modal.id = 'modal-copiar-email';
      modal.style.display = 'none';
      modal.innerHTML =
        '<div class="modal-content">' +
          '<h2 style="margin-bottom: 14px; color: var(--primary);">Email del cliente</h2>' +
          '<p style="color:#555; font-size:0.9rem; margin-bottom:10px;">No se pudo copiar automáticamente. Selecciona el email y cópialo con Ctrl + C.</p>' +
          '<input id="email-para-copiar" type="text" readonly>' +
          '<div class="modal-acciones">' +
            '<button type="button" class="btn" id="cerrar-email-para-copiar" style="width:auto; background:#95a5a6;">Cerrar</button>' +
          '</div>' +
        '</div>';
      document.body.appendChild(modal);
      modal.addEventListener('click', function (evento) {
        if (evento.target === modal) modal.style.display = 'none';
      });
      document.getElementById('cerrar-email-para-copiar').addEventListener('click', function () {
        modal.style.display = 'none';
      });
    }
    const input = document.getElementById('email-para-copiar');
    input.value = email;
    modal.style.display = 'flex';
    input.focus();
    input.select();
  }

  function copiarEmailMensaje(id) {
    const mensaje = mensajesGlobal.find(function (m) { return String(m.id) === String(id); });
    if (!mensaje || !mensaje.email) return;

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(mensaje.email).then(function () {
        mostrarAlerta('Email copiado: ' + mensaje.email);
      }).catch(function () {
        mostrarEmailParaCopiar(mensaje.email);
      });
    } else {
      mostrarEmailParaCopiar(mensaje.email);
    }
  }

  /* ---------- Reseñas con respuesta ---------- */
  window.renderizarResenasAdmin = function (resenas) {
    resenasGlobal = resenas || [];
    const contenedor = document.getElementById('lista-resenas-admin');
    if (!contenedor) return;

    if (!resenasGlobal.length) {
      contenedor.innerHTML = '<p class="admin-contacto-vacio">No hay reseñas.</p>';
      return;
    }

    contenedor.innerHTML = resenasGlobal.map(function (r) {
      const estrellasNum = Math.max(0, Math.min(5, Number(r.estrellas) || 0));
      const estrellas = '★'.repeat(estrellasNum) + '☆'.repeat(5 - estrellasNum);
      const estado = r.aprobada ? 'respondido' : 'nuevo';
      const estadoTexto = r.aprobada ? 'Publicada' : 'Pendiente';
      const respuesta = r.respuesta
        ? '<div class="resena-respuesta"><strong>Respuesta pública</strong><p>' + esc(r.respuesta) + '</p></div>'
        : '';

      return '<article class="resena-admin-card">' +
        '<div class="resena-admin-head">' +
          '<div><strong>' + esc(r.nombre) + '</strong><span class="estrellas">' + estrellas + '</span><small>' + fechaCorta(r.fecha) + '</small></div>' +
          '<span class="mensaje-estado ' + estado + '">' + estadoTexto + '</span>' +
        '</div>' +
        '<p class="resena-admin-texto">"' + esc(r.comentario) + '"</p>' +
        respuesta +
        '<div class="resena-admin-acciones">' +
          (r.aprobada
            ? '<button type="button" class="btn-resena-ocultar" onclick="aprobarResena(\'' + esc(String(r.id)) + '\', false)">🚫 Ocultar</button>'
            : '<button type="button" class="btn-resena-aprobar" onclick="aprobarResena(\'' + esc(String(r.id)) + '\', true)">✅ Aprobar</button>') +
          '<button type="button" class="btn-resena-responder" onclick="abrirRespuestaResena(\'' + esc(String(r.id)) + '\')">💬 Responder</button>' +
          '<button type="button" class="btn-resena-eliminar" onclick="eliminarResena(\'' + esc(String(r.id)) + '\')">🗑️ Eliminar</button>' +
        '</div>' +
      '</article>';
    }).join('');
  };

  function abrirRespuestaResena(id) {
    const resena = resenasGlobal.find(function (r) { return String(r.id) === String(id); });
    if (!resena) return;
    const texto = resena.respuesta || ('Hola ' + resena.nombre + ',\n\nGracias por tu reseña. ');
    abrirModal('resena', id, 'Responder a ' + resena.nombre, texto);
  }

  /* ---------- Guardar respuesta ---------- */
  async function guardarRespuesta() {
    const tipo = document.getElementById('respuesta-tipo').value;
    const id = document.getElementById('respuesta-id').value;
    const texto = campoTexto.value.trim();

    if (!texto) {
      mostrarAlerta('Escribe una respuesta antes de guardar.', 'error');
      return;
    }

    botonGuardar.disabled = true;

    try {
      if (tipo === 'mensaje') {
        const mensaje = mensajesGlobal.find(function (m) { return String(m.id) === String(id); });
        await fetchSupabase('/rest/v1/mensajes_contacto?id=eq.' + encodeURIComponent(id), {
          method: 'PATCH',
          body: JSON.stringify({
            respuesta: texto,
            respondido: true,
            leido: true,
            fecha_respuesta: new Date().toISOString()
          })
        });

        cerrarModalRespuesta();
        mostrarAlerta('Respuesta guardada. Se abrió tu correo: pulsa Enviar allí para que le llegue al cliente.');
        cargarMensajes();

        if (mensaje && mensaje.email) {
          const asunto = encodeURIComponent('Re: ' + (mensaje.asunto || 'Tu consulta'));
          const cuerpo = encodeURIComponent(texto);
          window.location.href = 'mailto:' + mensaje.email + '?subject=' + asunto + '&body=' + cuerpo;
        }
      } else if (tipo === 'resena') {
        await fetchSupabase('/rest/v1/resenas?id=eq.' + encodeURIComponent(id), {
          method: 'PATCH',
          body: JSON.stringify({
            respuesta: texto,
            respuesta_fecha: new Date().toISOString()
          })
        });

        cerrarModalRespuesta();
        mostrarAlerta('Respuesta publicada con la reseña.');
        cargarResenas();
      }
    } catch (error) {
      mostrarAlerta('Error al guardar la respuesta: ' + error.message, 'error');
    } finally {
      botonGuardar.disabled = false;
    }
  }

  /* ---------- Exponer acciones para los onclick del HTML inyectado ---------- */
  window.cargarMensajes = cargarMensajes;
  window.abrirRespuestaMensaje = abrirRespuestaMensaje;
  window.abrirRespuestaResena = abrirRespuestaResena;
  window.marcarMensajeLeido = marcarMensajeLeido;
  window.eliminarMensaje = eliminarMensaje;
  window.copiarEmailMensaje = copiarEmailMensaje;
})();
