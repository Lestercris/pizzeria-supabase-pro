// ============================================================
// Formulario de contacto público · Pizzería Hermanos Rivas
// Se inyecta en #contacto-root para no tocar el resto de la home.
// ============================================================

(function () {
  'use strict';

  const root = document.getElementById('contacto-root');
  if (!root) return;
  if (typeof SUPABASE_URL === 'undefined' || typeof SUPABASE_ANON_KEY === 'undefined') return;

  root.innerHTML =
    '<section class="contacto-home" id="contacto" aria-labelledby="contacto-title">' +
      '<div class="contacto-inner">' +
        '<div class="contacto-info">' +
          '<p class="contacto-kicker">Contacto</p>' +
          '<h2 id="contacto-title">¿Un pedido grande o un evento?</h2>' +
          '<p>Cumpleaños, comidas de empresa, celebraciones o cualquier plan con muchas pizzas: cuéntanos la fecha, el número de personas y lo que necesitas. Te preparamos una propuesta y te contestamos en privado por email.</p>' +
          '<p class="contacto-ejemplos">Cumpleaños · Empresas · Celebraciones</p>' +
          '<div class="contacto-directo">' +
            '<a href="tel:+34868965965">📞 868 965 965</a>' +
            '<a class="wa" href="https://wa.me/34601860462?text=Hola%2C%20quiero%20organizar%20un%20evento" target="_blank" rel="noopener noreferrer">💬 WhatsApp</a>' +
          '</div>' +
          '<p class="contacto-privacidad-nota">Usaremos tus datos únicamente para responderte. No los compartiremos con terceros.</p>' +
        '</div>' +
        '<form class="contacto-form" id="form-contacto" novalidate>' +
          '<div class="contacto-grid">' +
            '<label>Nombre<input id="contacto-nombre" name="nombre" type="text" maxlength="120" autocomplete="name" placeholder="Ej.: María López" required></label>' +
            '<label>Email<input id="contacto-email" name="email" type="email" maxlength="200" autocomplete="email" placeholder="Ej.: maria@email.com" required></label>' +
            '<label>Teléfono (opcional)<input id="contacto-telefono" name="telefono" type="tel" maxlength="30" autocomplete="tel" inputmode="tel" placeholder="Ej.: 600 123 456"></label>' +
            '<label>Asunto<input id="contacto-asunto" name="asunto" type="text" maxlength="160" placeholder="Ej.: Cotización para un cumpleaños" required></label>' +
          '</div>' +
          '<label class="contacto-full">Mensaje<textarea id="contacto-mensaje" name="mensaje" rows="5" maxlength="3000" aria-describedby="contacto-ayuda" placeholder="Ej.: Hola, quiero organizar un cumpleaños para 25 personas el sábado 20. Necesito 15 pizzas, entrantes y bebidas. ¿Me podéis preparar una propuesta?" required></textarea><span class="contacto-hint" id="contacto-ayuda">Indica fecha, número de personas y productos que necesitas. Así podremos prepararte un presupuesto más ajustado.</span></label>' +
          '<label class="contacto-check"><input type="checkbox" id="contacto-acepto" required> Acepto que me contesten por email y el tratamiento de mis datos para esta consulta.</label>' +
          '<input type="text" id="contacto-web" name="web" class="contacto-honeypot" tabindex="-1" autocomplete="off" aria-hidden="true">' +
          '<button type="submit" class="contacto-btn" id="contacto-btn">Enviar mensaje</button>' +
          '<p class="contacto-msg" id="contacto-msg" role="status" aria-live="polite"></p>' +
        '</form>' +
      '</div>' +
    '</section>';

  const form = document.getElementById('form-contacto');
  const boton = document.getElementById('contacto-btn');
  const mensajeEstado = document.getElementById('contacto-msg');

  function aviso(texto, correcto) {
    mensajeEstado.textContent = texto;
    mensajeEstado.className = 'contacto-msg ' + (correcto ? 'ok' : 'error');
  }

  form.addEventListener('submit', async function (evento) {
    evento.preventDefault();

    const nombre = document.getElementById('contacto-nombre').value.trim();
    const email = document.getElementById('contacto-email').value.trim();
    const telefono = document.getElementById('contacto-telefono').value.trim();
    const asunto = document.getElementById('contacto-asunto').value.trim();
    const mensaje = document.getElementById('contacto-mensaje').value.trim();
    const acepto = document.getElementById('contacto-acepto').checked;
    const honeypot = document.getElementById('contacto-web').value;

    // Los bots suelen rellenar este campo. No guardamos nada.
    if (honeypot) {
      form.reset();
      aviso('Mensaje enviado. Te contestaremos por email lo antes posible.', true);
      return;
    }

    if (!nombre || !email || !asunto || !mensaje) {
      aviso('Completa nombre, email, asunto y mensaje.', false);
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      aviso('Revisa el email: parece que no es válido.', false);
      return;
    }
    if (!acepto) {
      aviso('Marca la casilla para que podamos contestarte por email.', false);
      return;
    }

    boton.disabled = true;
    boton.textContent = 'Enviando...';

    try {
      const respuesta = await fetch(SUPABASE_URL + '/rest/v1/mensajes_contacto', {
        method: 'POST',
        headers: {
          'apikey': SUPABASE_ANON_KEY,
          'Authorization': 'Bearer ' + SUPABASE_ANON_KEY,
          'Content-Type': 'application/json',
          'Prefer': 'return=minimal'
        },
        body: JSON.stringify({ nombre: nombre, email: email, telefono: telefono, asunto: asunto, mensaje: mensaje })
      });

      if (!respuesta.ok) throw new Error('HTTP ' + respuesta.status);

      form.reset();
      aviso('✅ Mensaje enviado. Te contestaremos por email lo antes posible.', true);
    } catch (error) {
      aviso('No se pudo enviar. Inténtalo de nuevo o llámanos al 868 965 965.', false);
    } finally {
      boton.disabled = false;
      boton.textContent = 'Enviar mensaje';
    }
  });
})();
