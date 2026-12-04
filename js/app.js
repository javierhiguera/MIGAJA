
(function () {
  "use strict";

  var $ = function (s) {
    return document.querySelector(s);
  };

  var esc = function (s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
      }[c];
    });
  };

  var money = function (n) {
    return "$" + Math.round(n).toLocaleString("es-AR");
  };

  var ls = {
    get: function (k, d) {
      try {
        var v = localStorage.getItem(k);
        return v ? JSON.parse(v) : d;
      } catch (e) {
        return d;
      }
    },
    set: function (k, v) {
      try {
        localStorage.setItem(k, JSON.stringify(v));
      } catch (e) {}
    }
  };

  var IC = {
    cart: '<svg viewBox="0 0 24 24"><circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.5 12h11L21 7H6"/></svg>',
    heart: '<svg viewBox="0 0 24 24"><path d="M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z"/></svg>',
    x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>'
  };

  var catalogo = PRODUCTOS.slice();
  var supabase = null;

  function obtenerSupabase() {
    if (supabase) return supabase;

    if (
      typeof window.supabase === "undefined" ||
      typeof window.supabase.createClient !== "function"
    ) {
      throw new Error("La librería de Supabase no se cargó.");
    }

    supabase = window.supabase.createClient(
      SUPABASE_URL,
      SUPABASE_KEY
    );

    return supabase;
  }

  function buscarFotoAlternativa(producto, opcion) {
    if (!producto || !producto.fotos_opciones) return null;

    var buscada = String(opcion || "").trim().toLowerCase();

    var clave = Object.keys(producto.fotos_opciones).filter(function (k) {
      return k.trim().toLowerCase() === buscada;
    })[0];

    return clave ? producto.fotos_opciones[clave] : null;
  }

  function opcionDisponible(producto, opcion) {
    var estados = producto.opciones_disponibilidad || {};
    var buscada = String(opcion || "").trim().toLowerCase();

    var clave = Object.keys(estados).filter(function (k) {
      return k.trim().toLowerCase() === buscada;
    })[0];

    return clave === undefined || estados[clave] !== false;
  }

  function normalizarProducto(row) {
    var anterior = PRODUCTOS.filter(function (p) {
      return p.id === row.id;
    })[0] || {};

    var opciones = Array.isArray(row.opciones)
      ? row.opciones
      : anterior.opciones || [];

    var foto = row.foto || anterior.foto || "";

    return {
      id: row.id,
      categoria: row.categoria || anterior.categoria || "Otros",
      nombre: row.nombre || anterior.nombre || row.id,
      descripcion: row.descripcion || anterior.descripcion || "",
      precio: Number(row.precio),
      foto: foto,
      opciones: opciones,
      disponible: row.disponible !== false,
      opciones_disponibilidad:
        row.opciones_disponibilidad &&
        typeof row.opciones_disponibilidad === "object" &&
        !Array.isArray(row.opciones_disponibilidad)
          ? row.opciones_disponibilidad
          : anterior.opciones_disponibilidad || {},
      venta: anterior.venta || {
        unidad: "kg",
        etiqueta: "el kilo"
      },
      fotos_opciones: anterior.fotos_opciones || null
    };
  }

  async function cargarProductos() {
    try {
      var db = obtenerSupabase();

      var resultado = await db
        .from("productos")
        .select("id,categoria,nombre,descripcion,precio,foto,opciones,disponible,opciones_disponibilidad")
        .order("id");

      if (resultado.error) {
        throw resultado.error;
      }

      if (!Array.isArray(resultado.data) || !resultado.data.length) {
        throw new Error("Supabase no devolvió productos.");
      }

      var nuevos = resultado.data.map(normalizarProducto);

      var ordenProductos = [
        "clasica",
        "crispy",
        "semillas",
        "nuggets",
        "rellena"
      ];

      nuevos.sort(function (a, b) {
        var posA = ordenProductos.indexOf(a.id);
        var posB = ordenProductos.indexOf(b.id);

        if (posA === -1) posA = 999;
        if (posB === -1) posB = 999;

        return posA - posB;
      });

      var validos = nuevos.filter(function (p) {
        return p.id &&
          Number.isFinite(p.precio) &&
          p.precio >= 0 &&
          Array.isArray(p.opciones);
      });

      if (!validos.length) {
        throw new Error("El catálogo recibido no contiene productos válidos.");
      }

      catalogo = validos;

      depurar();
      renderChips();
      refrescar();

      console.info("Catálogo cargado desde Supabase:", catalogo.length);

    } catch (err) {
      console.error("Error cargando productos desde Supabase:", err);

      toast("No se pudo actualizar el catálogo. Se usa el catálogo local.");

      catalogo = PRODUCTOS.slice();

      depurar();
      renderChips();
      refrescar();
    }
  }

  var S = {
    cart: ls.get("mg-cart", []),
    favs: ls.get("mg-favs", []),
    fotoOpcionSeleccionada: {},
    cat: "Todas",
    open: false,
    step: 0,
    done: null,
    busy: false,
    error: "",
    f: {
      nombre: "",
      tel: "",
      email: "",
      modo: "Retiro",
      zona: "",
      calle: "",
      altura: "",
      piso: "",
      ref: "",
      pago: CONFIG.pagos[0],
      obs: ""
    }
  };

  var prod = function (id) {
    return catalogo.filter(function (p) {
      return p.id === id;
    })[0];
  };

  var zona = function () {
    return CONFIG.envio.zonas.filter(function (z) {
      return z.nombre === S.f.zona;
    })[0];
  };

  var save = function () {
    ls.set("mg-cart", S.cart);
  };

  var toast = function (m) {
    var t = $("#toast");
    if (!t) return;

    t.textContent = m;
    t.classList.add("on");

    clearTimeout(toast.h);

    toast.h = setTimeout(function () {
      t.classList.remove("on");
    }, 1600);
  };

  function horarioPedidosAbierto() {
    var cfg = CONFIG.orderHours;
    if (!cfg || !cfg.days) return false;

    var parts = new Intl.DateTimeFormat("en-US", {
      timeZone: cfg.timezone || "America/Argentina/Buenos_Aires",
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23"
    }).formatToParts(new Date());

    var values = {};

    parts.forEach(function (part) {
      values[part.type] = part.value;
    });

    var days = {
      Sun: 0,
      Mon: 1,
      Tue: 2,
      Wed: 3,
      Thu: 4,
      Fri: 5,
      Sat: 6
    };

    var day = days[values.weekday];
    var now = Number(values.hour) * 60 + Number(values.minute);
    var slots = cfg.days[day] || [];

    return slots.some(function (slot) {
      var from = Number(slot.from.slice(0, 2)) * 60 +
        Number(slot.from.slice(3, 5));

      var to = Number(slot.to.slice(0, 2)) * 60 +
        Number(slot.to.slice(3, 5));

      return now >= from && now < to;
    });
  }

  function mensajeHorarioPedidos() {
    return "La toma de pedidos está cerrada. Horarios: lunes a viernes de 10:00 a 14:00 y de 17:00 a 20:00; sábados de 10:00 a 14:00. Domingos cerrado.";
  }

  var qtxt = function (p, n) {
    return p.venta.unidad === "kg"
      ? String(n) + " kg"
      : n + " u.";
  };

  function calcularTotales() {
    var lineas = [];
    var subtotal = 0;

    S.cart.forEach(function (l, idx) {
      var p = prod(l.id);
      if (!p) return;

      var m = p.precio * l.n;
      subtotal += m;

      lineas.push({
        txt: p.nombre + (p.opciones.length > 1 ? " (" + l.op + ")" : ""),
        q: qtxt(p, l.n),
        pu: p.precio,
        m: m,
        ok: true,
        idx: idx
      });
    });

    var envio = 0;

    if (S.f.modo === "Envío" && zona()) {
      envio = zona().costo;
    }

    return {
      L: lineas,
      sub: subtotal,
      env: envio,
      total: subtotal + envio
    };
  }

  function depurar() {
    S.cart = S.cart.filter(function (l) {
      var p = prod(l.id);

      return p &&
        p.disponible !== false &&
        p.opciones.indexOf(l.op) > -1 &&
        opcionDisponible(p, l.op) &&
        l.n > 0 &&
        Number.isInteger(l.n);
    });

    save();
  }

  function line(t, id, op) {
    return S.cart.filter(function (l) {
      return l.t === t && l.id === id && l.op === (op || "");
    })[0];
  }

  function add(t, id, op, d) {
    var p = t === "p" ? prod(id) : null;
    var l = line(t, id, op);

    if (p && p.disponible === false) return;

    if (p && !opcionDisponible(p, op)) {
      toast("Esta variedad no está disponible");
      return;
    }

    var nuevoValor = (l ? l.n : 0) + d;

    if (d < 0 && nuevoValor < 0) return;
    if (!Number.isInteger(nuevoValor)) return;

    if (nuevoValor <= 0) {
      S.cart = S.cart.filter(function (x) {
        return x !== l;
      });

      if (l) toast("Producto eliminado");

    } else if (l) {
      l.n = nuevoValor;
      toast("Cantidad actualizada");

    } else {
      S.cart.push({
        t: t,
        id: id,
        op: op || "",
        n: nuevoValor
      });

      toast("Agregado al carrito");
    }

    save();
    refrescar();
  }

  function renderChips() {
    var contenedor = $("#chips");
    if (!contenedor) return;

    var cats = ["Todas"];

    catalogo.forEach(function (p) {
      if (cats.indexOf(p.categoria) < 0) {
        cats.push(p.categoria);
      }
    });

    cats.push("Favoritos");

    contenedor.innerHTML = cats.map(function (c) {
      return '<button type="button" class="chip' +
        (S.cat === c ? " on" : "") +
        '" data-a="cat" data-v="' + esc(c) + '">' +
        esc(c) + "</button>";
    }).join("");
  }

  function foto(src, alt) {
    return '<div class="ph0">' +
      (src
        ? '<img loading="lazy" src="' + esc(src) +
          '" alt="' + esc(alt) + '">'
        : "Foto próximamente") +
      "</div>";
  }

  function renderLista() {
    var contenedor = $("#lista");
    if (!contenedor) return;

    var v = catalogo.filter(function (p) {
      var okc = S.cat === "Todas" ||
        (S.cat === "Favoritos"
          ? S.favs.indexOf(p.id) > -1
          : p.categoria === S.cat);

      return okc && p.disponible !== false;
    });

    contenedor.innerHTML = v.map(function (p) {
      var op = S.fotoOpcionSeleccionada[p.id] || p.opciones[0];
      var f = buscarFotoAlternativa(p, op) || p.foto;

      var cantidad = S.cart.filter(function (l) {
        return l.id === p.id;
      }).reduce(function (a, l) {
        return a + l.n;
      }, 0);

      return '<article class="product">' +
        '<button type="button" class="fav' +
        (S.favs.indexOf(p.id) > -1 ? " on" : "") +
        '" data-a="fav" data-id="' + esc(p.id) + '">' +
        IC.heart + "</button>" +
        foto(f, p.nombre) +
        '<div class="product-info">' +
        '<span class="category">' + esc(p.categoria) + "</span>" +
        "<h3>" + esc(p.nombre) + "</h3>" +
        "<p>" + esc(p.descripcion) + "</p>" +
        '<div class="price">' + money(p.precio) +
        '<small> / ' + esc(p.venta.etiqueta) + "</small></div>" +
        (p.opciones.length > 1
          ? '<label class="option-label">Variedad<select data-a="opcion" data-id="' +
            esc(p.id) + '">' +
            p.opciones.map(function (o) {
              return '<option value="' + esc(o) + '"' +
                (o === op ? " selected" : "") + ">" +
                esc(o) + "</option>";
            }).join("") +
            "</select></label>"
          : "") +
        '<div class="product-actions">' +
        '<button type="button" class="btn add" data-a="add" data-t="p" data-id="' +
        esc(p.id) + '" data-op="' + esc(op) + '" data-d="1">Agregar</button>' +
        (cantidad ? '<span class="quantity">' + cantidad + " kg</span>" : "") +
        "</div></div></article>";
    }).join("");

    if (!v.length) {
      contenedor.innerHTML =
        '<p class="empty">No hay productos disponibles en esta categoría.</p>';
    }
  }

  function itemsHtml(c, editable) {
    return c.L.map(function (l) {
      return '<div class="cart-item">' +
        "<div><b>" + esc(l.txt) + "</b><small>" +
        esc(l.q) + " · " + money(l.pu) + " / kg</small></div>" +
        "<strong>" + money(l.m) + "</strong>" +
        (editable
          ? '<div class="quantity-controls">' +
            '<button type="button" data-a="line" data-i="' + l.idx + '" data-d="-1">−</button>' +
            "<span>" + l.q + "</span>" +
            '<button type="button" data-a="line" data-i="' + l.idx + '" data-d="1">+</button>' +
            '<button type="button" data-a="del" data-i="' + l.idx + '">Eliminar</button>' +
            "</div>"
          : "") +
        "</div>";
    }).join("");
  }

  function totHtml(c) {
    return '<div class="totals">' +
      "<p><span>Subtotal</span><b>" + money(c.sub) + "</b></p>" +
      "<p><span>Envío</span><b>" + money(c.env) + "</b></p>" +
      '<p class="total"><span>Total</span><b>' + money(c.total) + "</b></p>" +
      "</div>";
  }

  function refrescar() {
    renderLista();
    renderBar();

    if (S.open) {
      renderPanel();
    }
  }

  function renderBar() {
    var c = calcularTotales();
    var cantidad = S.cart.reduce(function (a, l) {
      return a + l.n;
    }, 0);

    var icono = $("#ic");
    var contador = $("#cnt");
    var barra = $(".bottom-nav");
    var textoBarra = $("#barTxt");
    var totalBarra = $("#barTot");
    var contadorBarra = $("#barCount");

    if (icono) {
      icono.innerHTML = IC.cart;
    }

    if (contador) {
      contador.textContent = cantidad;
    }

    if (barra) {
      barra.hidden = cantidad === 0;
    }

    if (textoBarra) {
      textoBarra.textContent = "Ver pedido";
    }

    if (totalBarra) {
      totalBarra.textContent = cantidad ? money(c.total) : "";
    }

    if (contadorBarra) {
      contadorBarra.textContent = cantidad;
    }
  }

  function renderInfo() {
    var el = $("#infoBody");
    if (!el) return;

    el.innerHTML =
      "<p>" + esc(CONFIG.slogan) + "</p>" +
      "<p>" + esc(CONFIG.direccionRetiro) + "</p>" +
      "<p>" + esc(CONFIG.horarios) + "</p>";
  }

  function validar(paso) {
    if (!S.cart.length) return "El carrito está vacío.";

    if (paso === 0) return "";

    var f = S.f;

    if (!f.nombre.trim()) return "Ingresá tu nombre y apellido.";
    if (!f.tel.trim()) return "Ingresá un número de WhatsApp.";

    if (f.modo === "Envío") {
      if (!f.zona) return "Seleccioná una zona de envío.";
      if (!f.calle.trim()) return "Ingresá la calle.";
      if (!f.altura.trim()) return "Ingresá la altura.";
    }

    if (!f.pago) return "Seleccioná un medio de pago.";

    return "";
  }

  function waUrl(id, c) {
    var t = [
      "*PEDIDO MIGAJA*",
      "",
      "Pedido: " + id,
      "Cliente: " + S.f.nombre,
      "WhatsApp: " + S.f.tel,
      "",
      "*PRODUCTOS*"
    ];

    c.L.forEach(function (l) {
      t.push("• " + l.txt + " — " + l.q + " — " + money(l.m));
    });

    t.push(
      "",
      "Subtotal: " + money(c.sub),
      "Envío: " + money(c.env),
      "*TOTAL: " + money(c.total) + "*",
      "",
      "Entrega: " + S.f.modo
    );

    if (S.f.modo === "Envío") {
      t.push(
        "Zona: " + S.f.zona,
        "Dirección: " + S.f.calle + " " + S.f.altura
      );

      if (S.f.piso) t.push("Piso/depto: " + S.f.piso);
      if (S.f.ref) t.push("Referencia: " + S.f.ref);
    } else {
      t.push("Retiro: " + CONFIG.direccionRetiro);
    }

    t.push("Pago: " + S.f.pago);

    if (S.f.obs) {
      t.push("Observaciones: " + S.f.obs);
    }

    t.push("", "Gracias por elegir MIGAJA.");

    return "https://wa.me/" + CONFIG.whatsapp +
      "?text=" + encodeURIComponent(t.join("\n"));
  }

  function renderPanel() {
    var pb = $("#pb");
    if (!pb) return;

    var c = calcularTotales();
    var f = S.f;
    var h = "";

    if (S.step === 0) {
      h = '<p class="steps">Paso 1 de 2</p>';

      if (!c.L.length) {
        h += '<p class="empty">Tu carrito está vacío.</p>';
      } else {
        h += itemsHtml(c, true);
        h += totHtml(c);
      }

      h += '<div class="nav">' +
        '<button type="button" class="btn o" data-a="fin">Seguir comprando</button>' +
        '<button type="button" class="btn r" data-a="next">Continuar</button>' +
        "</div>";

    } else if (S.step === 1) {
      h = '<p class="steps">Paso 2 de 2</p>';

      h += '<label class="fld">Nombre y apellido<input data-f="nombre" value="' +
        esc(f.nombre) + '" autocomplete="name"></label>';

      h += '<label class="fld">WhatsApp<input data-f="tel" type="tel" value="' +
        esc(f.tel) + '" autocomplete="tel"></label>';

      h += '<label class="fld">Correo electrónico (opcional)<input data-f="email" type="email" value="' +
        esc(f.email) + '" autocomplete="email"></label>';

      h += '<div class="seg">' +
        '<button type="button" data-a="modo" data-v="Retiro" class="' +
        (f.modo === "Retiro" ? "on" : "") + '">Retiro sin cargo</button>' +
        '<button type="button" data-a="modo" data-v="Envío" class="' +
        (f.modo === "Envío" ? "on" : "") + '">Envío a domicilio</button>' +
        "</div>";

      if (f.modo === "Envío") {
        h += '<label class="fld">Zona<select data-f="zona">' +
          '<option value="">Seleccionar zona</option>' +
          CONFIG.envio.zonas.map(function (z) {
            return '<option value="' + esc(z.nombre) + '"' +
              (f.zona === z.nombre ? " selected" : "") + ">" +
              esc(z.nombre) + " · " + money(z.costo) +
              "</option>";
          }).join("") +
          "</select></label>";

        h += '<label class="fld">Calle<input data-f="calle" value="' +
          esc(f.calle) + '"></label>';

        h += '<label class="fld">Altura<input data-f="altura" inputmode="numeric" value="' +
          esc(f.altura) + '"></label>';

        h += '<label class="fld">Piso / depto (opcional)<input data-f="piso" value="' +
          esc(f.piso) + '"></label>';

        h += '<label class="fld">Referencias (opcional)<input data-f="ref" value="' +
          esc(f.ref) + '"></label>';
      }

      h += '<div class="box" style="background:#E3DCD3; border:none; margin-top:20px;">' +
        '<b>Horarios de entrega y retiro</b><br>' +
        'Lunes a viernes: 10:00 a 14:00 y 17:00 a 20:00 hs.<br>' +
        'Sábados: 10:00 a 14:00 hs.<br>' +
        'Domingos: cerrado.<br><br>' +
        'La entrega o el retiro se coordina por WhatsApp dentro de estos horarios.</div>';

      h += '<div class="seg">' +
        CONFIG.pagos.map(function (p) {
          return '<button type="button" data-a="pago" data-v="' + esc(p) +
            '" class="' + (f.pago === p ? "on" : "") + '">' +
            esc(p) + "</button>";
        }).join("") + "</div>";

      if (f.pago === "Transferencia") {
        h += '<div class="box">Alias: <b>' + esc(CONFIG.alias) +
          "</b><br>Titular: <b>" + esc(CONFIG.titular) +
          "</b><br>Importe: <b>" + money(c.total) +
          '</b><br>Enviá el comprobante por WhatsApp.</div>';
      } else {
        h += '<div class="box">Pago en efectivo al retirar o recibir el pedido.</div>';
      }

      h += '<label class="fld">Observaciones (opcional)<textarea data-f="obs" rows="3">' +
        esc(f.obs) + "</textarea></label>";

      h += totHtml(c);

      h += '<div class="err" id="err" role="alert"></div>' +
        '<div class="nav">' +
        '<button type="button" class="btn o" data-a="prev">Atrás</button>' +
        '<button type="button" class="btn r" data-a="next">Ver resumen</button>' +
        "</div>";

    } else if (S.step === 2) {
      h = '<p class="steps">Paso ' + S.step + " de 2</p>";

      h += "<p><b>" + esc(f.nombre) + "</b> · " + esc(f.tel) +
        "<br>" + esc(f.modo) +
        (f.modo === "Envío"
          ? ": " + esc(f.calle + " " + f.altura +
            (f.piso ? ", " + f.piso : "") + " (" + f.zona + ")")
          : ": " + esc(CONFIG.direccionRetiro)) +
        "<br>Entrega o retiro dentro del horario de atención<br>Pago: " +
        esc(f.pago) + (f.obs ? "<br>Obs.: " + esc(f.obs) : "") +
        "</p>" + itemsHtml(c, false);

      h += totHtml(c);

      h += '<div class="err" id="err" role="alert">' +
        esc(S.error) + "</div>" +
        '<div class="nav">' +
        '<button type="button" class="btn o" data-a="prev">Atrás</button>' +
        '<button type="button" class="btn r" data-a="confirm"' +
        (S.busy ? " disabled" : "") + ">" +
        (S.busy ? "Registrando..." : "Confirmar pedido") +
        "</button></div>";
    }

    if (!horarioPedidosAbierto()) {
      h = '<div class="box" role="status">' +
        esc(mensajeHorarioPedidos()) + "</div>" + h;
    }

    pb.innerHTML = h;
  }

  function abrir(v) {
    S.open = v;

    var overlay = $("#ov");
    if (overlay) overlay.hidden = !v;

    if (v) {
      renderPanel();

      var cerrar = $("#x");
      if (cerrar) cerrar.focus();
    }

    renderBar();
  }

  async function confirmar() {
    if (S.busy) return;

    if (!horarioPedidosAbierto()) {
      renderPanel();
      toast(mensajeHorarioPedidos());
      return;
    }

    var c = calcularTotales();

    if (!c.L.length) return;

    var m = validar(1);

    if (m) {
      S.step = 1;
      renderPanel();

      var errorValidacion = $("#err");
      if (errorValidacion) errorValidacion.textContent = m;

      return;
    }

    S.busy = true;
    S.error = "";
    renderPanel();

    var popup = null;

    try {
      var db = obtenerSupabase();

      var direccion = null;
      var zonaEntrega = null;

      if (S.f.modo === "Envío") {
        direccion = S.f.calle.trim() + " " + S.f.altura.trim();

        if (S.f.piso.trim()) {
          direccion += ", " + S.f.piso.trim();
        }

        if (S.f.ref.trim()) {
          direccion += ". Referencia: " + S.f.ref.trim();
        }

        zonaEntrega = S.f.zona;
      }

      var detallesArray = S.cart.map(function (l) {
        return {
          producto_id: l.id,
          cantidad: l.n,
          opcion: l.op
        };
      });

      popup = window.open("about:blank", "_blank");

      var resultado = await db.rpc("crear_pedido_completo", {
        p_cliente_nombre: S.f.nombre.trim(),
        p_cliente_telefono: S.f.tel.trim(),
        p_metodo_pago: S.f.pago,
        p_modalidad: S.f.modo,
        p_observaciones: S.f.obs.trim() || null,
        p_direccion: direccion,
        p_zona: zonaEntrega,
        p_detalles: detallesArray
      });

      if (resultado.error) {
        throw new Error(resultado.error.message);
      }

      var data = resultado.data;

      if (!data || data.exito !== true || !data.pedido_id) {
        throw new Error("Supabase no devolvió una confirmación válida del pedido.");
      }

      var id = data.pedido_id;
      c.env = Number(data.costo_envio);
      c.total = Number(data.total);
      c.sub = c.total - c.env;

      if (!Number.isFinite(c.total) || !Number.isFinite(c.env)) {
        throw new Error("Supabase devolvió importes inválidos.");
      }

      var url = waUrl(id, c);

      if (popup && !popup.closed) {
        popup.location.href = url;
      }

      var hist = ls.get("mg-hist", []);

      hist.unshift({
        id: id,
        lines: S.cart.slice()
      });

      ls.set("mg-hist", hist.slice(0, 8));

      S.done = {
        id: id,
        url: url
      };

      S.error = "";
      S.cart = [];
      save();
      refrescar();
      toast("Pedido guardado en Supabase");

    } catch (err) {
      console.error("Error guardando pedido:", err);

      if (popup && !popup.closed) {
        popup.close();
      }

      S.done = null;
      S.error = "No se pudo registrar el pedido: " +
        (err.message || "Error desconocido.");

      renderPanel();
      toast("No se pudo registrar el pedido");

    } finally {
      S.busy = false;
      renderPanel();
    }
  }

  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-a]");
    if (!b) return;

    var a = b.getAttribute("data-a");
    var v = b.getAttribute("data-v");
    var i = +b.getAttribute("data-i");

    if (a === "cat") {
      S.cat = v;
      renderChips();
      renderLista();

    } else if (a === "add") {
      var idProducto = b.getAttribute("data-id");
      var opcionProducto = b.getAttribute("data-op");
      var producto = prod(idProducto);

      if (producto && producto.fotos_opciones) {
        S.fotoOpcionSeleccionada[idProducto] = opcionProducto;
      }

      add(
        b.getAttribute("data-t"),
        idProducto,
        opcionProducto,
        +b.getAttribute("data-d")
      );

    } else if (a === "fav") {
      var k = S.favs.indexOf(b.getAttribute("data-id"));

      if (k > -1) {
        S.favs.splice(k, 1);
      } else {
        S.favs.push(b.getAttribute("data-id"));
      }

      ls.set("mg-favs", S.favs);
      renderLista();

    } else if (a === "line") {
      var l = S.cart[i];

      if (l) {
        add(l.t, l.id, l.op, +b.getAttribute("data-d"));
      }

    } else if (a === "del") {
      var item = S.cart[i];

      if (item) {
        S.cart.splice(i, 1);
        save();
        refrescar();
        toast("Producto eliminado");
      }

    } else if (a === "vaciar") {
      S.cart = [];
      save();
      refrescar();

    } else if (a === "modo") {
      S.f.modo = v;
      S.error = "";
      renderPanel();

    } else if (a === "pago") {
      S.f.pago = v;
      renderPanel();

    } else if (a === "prev") {
      S.step = Math.max(0, S.step - 1);
      renderPanel();

    } else if (a === "next") {
      var m = validar(S.step);

      if (m) {
        var error = $("#err");
        if (error) error.textContent = m;
        return;
      }

      S.error = "";
      S.step++;
      renderPanel();

    } else if (a === "confirm") {
      confirmar();

    } else if (a === "fin") {
      S.done = null;
      S.error = "";
      S.step = 0;
      abrir(false);

    } else if (a === "copy") {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(CONFIG.alias).then(function () {
          toast("Alias copiado");
        }, function () {
          toast("Alias: " + CONFIG.alias);
        });
      } else {
        toast("Alias: " + CONFIG.alias);
      }
    }
  });

  document.addEventListener("change", function (e) {
    var objetivo = e.target;

    if (objetivo.matches('select[data-a="opcion"]')) {
      var id = objetivo.getAttribute("data-id");
      S.fotoOpcionSeleccionada[id] = objetivo.value;
      renderLista();
      return;
    }

    var k = objetivo.getAttribute("data-f");

    if (k && objetivo.tagName === "SELECT") {
      S.f[k] = objetivo.value;
      renderPanel();
    }
  });

  var panelBody = $("#pb");

  if (panelBody) {
    panelBody.addEventListener("input", function (e) {
      var k = e.target.getAttribute("data-f");

      if (k && e.target.tagName !== "SELECT") {
        S.f[k] = e.target.value;
      }
    });
  }

  var cartButton = $("#cartBtn");

  if (cartButton) {
    cartButton.addEventListener("click", function () {
      S.step = 0;
      S.done = null;
      S.error = "";
      abrir(true);
    });
  }

  var bottomButton = $("#barBtn");

  if (bottomButton) {
    bottomButton.addEventListener("click", function () {
      S.step = 0;
      S.done = null;
      S.error = "";
      abrir(true);
    });
  }

  var closeButton = $("#x");

  if (closeButton) {
    closeButton.addEventListener("click", function () {
      abrir(false);
    });
    closeButton.innerHTML = IC.x;
  }

  var overlay = $("#ov");

  if (overlay) {
    overlay.addEventListener("click", function (e) {
      if (e.target === this) abrir(false);
    });
  }

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && S.open) {
      abrir(false);
    }
  });

  var heroImage = $("#heroImg");

  if (heroImage) {
    heroImage.addEventListener("error", function () {
      this.remove();
    });
  }

  depurar();
  renderChips();
  renderInfo();
  refrescar();

  setInterval(renderBar, 60000);

  cargarProductos();

})();
