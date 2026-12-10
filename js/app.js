(function () {
  "use strict";

  var $ = function (s) { return document.querySelector(s); };

  var esc = function (s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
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
      try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {}
    }
  };

  var IC = {
    cart: '<svg viewBox="0 0 24 24"><circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.5 12h11L21 7H6"/></svg>',
    heart: '<svg viewBox="0 0 24 24"><path d="M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z"/></svg>',
    x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
    left: '<svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg>',
    right: '<svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>'
  };

  var catalogo = PRODUCTOS.slice();
  var supabase = null;

  var estadoLocal = {
    cerradoManual: false,
    cargado: false,
    cargando: false
  };

  function obtenerSupabase() {
    if (supabase) return supabase;

    if (
      typeof window.supabase === "undefined" ||
      typeof window.supabase.createClient !== "function"
    ) {
      throw new Error("La librería de Supabase no se cargó.");
    }

    supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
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

    var clave = Object.keys(estados).find(function (k) {
      return String(k).trim().toLowerCase() === buscada;
    });

    return clave === undefined || estados[clave] !== false;
  }

  function normalizarProducto(row) {
    var anterior = PRODUCTOS.filter(function (p) {
      return p.id === row.id;
    })[0] || {};

    var opciones = Array.isArray(row.opciones)
      ? row.opciones
      : anterior.opciones || [];

    return {
      id: row.id,
      categoria: row.categoria || anterior.categoria || "Otros",
      nombre: row.nombre || anterior.nombre || row.id,
      descripcion: row.descripcion || anterior.descripcion || "",
      precio: Number(row.precio),
      foto: row.foto || anterior.foto || "",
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

      if (resultado.error) throw resultado.error;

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
    calIdx: 0,
    confirmVaciar: false,
    done: null,
    busy: false,
    error: "",
    f: {
      nombre: "",
      modo: "Retiro",
      fechaRetiro: "",
      horaRetiro: "",
      pago: CONFIG.pagos[0],
      obs: ""
    }
  };

  var prod = function (id) {
    return catalogo.filter(function (p) {
      return p.id === id;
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

  async function cargarEstadoLocal() {
    if (estadoLocal.cargando) return;

    estadoLocal.cargando = true;

    try {
      var db = obtenerSupabase();

      var resultado = await db
        .from("estado_local")
        .select("cerrado_manual")
        .eq("id", 1)
        .single();

      if (resultado.error) throw resultado.error;

      if (!resultado.data ||
          typeof resultado.data.cerrado_manual !== "boolean") {
        throw new Error("Supabase devolvió un estado local inválido.");
      }

      var eraPrimeraCarga = !estadoLocal.cargado;
      var cambioEstado =
        estadoLocal.cerradoManual !== resultado.data.cerrado_manual;

      estadoLocal.cerradoManual = resultado.data.cerrado_manual;
      estadoLocal.cargado = true;

      if (eraPrimeraCarga || cambioEstado) {
        refrescar();
      }

    } catch (err) {
      console.error("Error consultando el estado del local:", err);

      if (!estadoLocal.cargado) {
        refrescar();
      }

    } finally {
      estadoLocal.cargando = false;
    }
  }

  function horarioRegularAbierto() {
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

  function horarioPedidosAbierto() {
    return estadoLocal.cargado &&
      !estadoLocal.cerradoManual &&
      horarioRegularAbierto();
  }

  function mensajeHorarioPedidos() {
    if (!estadoLocal.cargado) {
      return "No se pudo verificar el estado del local.\nIntentá nuevamente más tarde.";
    }

    if (estadoLocal.cerradoManual) {
      return "Hoy no estamos tomando pedidos.\n¡Te esperamos mañana!";
    }

    var prox = proximaApertura();

    return "La toma de pedidos está cerrada" +
      (prox ? " · abrimos " + prox : ".");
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

    return {
      L: lineas,
      sub: subtotal,
      env: 0,
      total: subtotal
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

      return okc;
    });

    contenedor.innerHTML = v.length ? v.map(function (p) {
      var opcionesDisponibles = p.opciones.filter(function (op) {
        return opcionDisponible(p, op);
      });

      var off = p.disponible === false;

      var fav = S.favs.indexOf(p.id) > -1;
      var currentFoto = p.foto;

      if (p.fotos_opciones && opcionesDisponibles.length) {
        var opSeleccionada =
          S.fotoOpcionSeleccionada[p.id] || opcionesDisponibles[0];

        if (!opcionDisponible(p, opSeleccionada)) {
          opSeleccionada = opcionesDisponibles[0];
        }

        var fotoOpcion = buscarFotoAlternativa(p, opSeleccionada);

        if (fotoOpcion) {
          currentFoto = fotoOpcion;
        }
      }

      var opts = p.opciones.map(function (op) {
        var disponible = !off && opcionDisponible(p, op);

        if (!disponible) {
          return '<div class="opt">' +
            '<span>' +
            esc(p.opciones.length > 1 ? op : "Cantidad") +
            '</span>' +
            '<span class="tag">Reponiendo stock</span>' +
            '</div>';
        }

        var l = line("p", p.id, op);
        var cant = l ? l.n : 0;

        return '<div class="opt"><span>' +
          esc(p.opciones.length > 1 ? op : "Cantidad") +
          '</span><div class="st">' +
          '<button type="button" data-a="add" data-t="p" data-id="' +
          esc(p.id) + '" data-op="' + esc(op) +
          '" data-d="-1" aria-label="Restar"' +
          (cant <= 0 ? " disabled" : "") +
          '>−</button><span>' + cant +
          ' kg</span><button type="button" data-a="add" data-t="p" data-id="' +
          esc(p.id) + '" data-op="' + esc(op) +
          '" data-d="1" aria-label="Sumar">+</button>' +
          '</div></div>';
      }).join("");

      var kgProducto = opcionesDisponibles.reduce(function (a, op) {
        var l = line("p", p.id, op);
        return a + (l ? l.n : 0);
      }, 0);

      var subHtml = kgProducto > 0
        ? '<div class="sub-line">' + kgProducto + " kg · " +
          money(kgProducto * p.precio) + "</div>"
        : "";

      return '<article class="card' +
        ((off || !opcionesDisponibles.length) ? ' is-off' : '') + '">' +
        foto(currentFoto, p.nombre) +
        '<div class="cb"><h3>' + esc(p.nombre) +
        '<button type="button" class="fav' + (fav ? " on" : "") +
        '" data-a="fav" data-id="' + esc(p.id) +
        '" aria-label="Favorito: ' + esc(p.nombre) +
        '" aria-pressed="' + fav + '">' + IC.heart +
        "</button></h3><p>" + esc(p.descripcion) +
        '</p><div class="price">' + money(p.precio) +
        " <small>" + esc(p.venta.etiqueta) + "</small></div>" +
        (off
          ? '<div class="tag">Reponiendo stock</div>'
          : opts + subHtml) +
        "</div></article>";
    }).join("") : '<p class="tag">No encontramos ese producto.</p>';
  }

  function renderInfo() {
    var contenedor = $("#infoBody");
    if (!contenedor) return;

    var b = [
      ["Cómo comprar", "Elegí tus milanesas, armá el carrito y confirmá el pedido. Se abrirá WhatsApp con el resumen para que lo envíes directamente."],
      ["Retiro de pedidos", "Retiro sin cargo en <b>Av. Obispo Jorge Novak 2076, Florencio Varela</b>. Seleccioná el día y horario disponibles al finalizar la compra."],
      ["Medios de pago", "Transferencia o efectivo.<br><b>Alias:</b> migaja.com.ar<br><b>Titular:</b> Pedro Javier Higuera Marin.<br><button type='button' class='copy-btn' data-a='copy'>Copiar alias</button>"],
      ["Horarios de retiro", "<span class='hrow' data-d='1,2,3,4,5,6'><b>Lunes a sábado:</b> 10:00 a 22:00 hs.</span><span class='hrow' data-d='0'><b>Domingos:</b> Cerrado.</span>"],
      ["Conservación", "Mantené las milanesas refrigeradas hasta el momento de prepararlas. Cocinalas completamente antes de consumirlas."],
      ["Promociones y contacto", "Enterate de promociones, novedades y nuevos productos.<span class='info-social'><a class='info-social-link info-whatsapp' href='https://wa.me/5491173537313?text=Hola%20MIGAJA%2C%20quiero%20agendar%20su%20contacto%20para%20recibir%20promociones%20y%20novedades.' target='_blank' rel='noopener noreferrer'>WhatsApp · Agendar contacto</a><a class='info-social-link info-instagram' href='https://www.instagram.com/migaja.com.ar/' target='_blank' rel='noopener noreferrer'>Instagram · @migaja.com.ar</a></span>"]
    ];

    contenedor.innerHTML = b.map(function (x) {
      return "<div><h3>" + esc(x[0]) + "</h3><p>" + x[1] + "</p></div>";
    }).join("");
  }

  function ahoraAR() {
    var cfg = CONFIG.orderHours || {};

    var parts = new Intl.DateTimeFormat("en-US", {
      timeZone: cfg.timezone || "America/Argentina/Buenos_Aires",
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23"
    }).formatToParts(new Date());

    var v = {};
    parts.forEach(function (p) {
      v[p.type] = p.value;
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

    return {
      day: days[v.weekday],
      min: Number(v.hour) * 60 + Number(v.minute)
    };
  }

  function proximaApertura() {
    var cfg = CONFIG.orderHours;
    if (!cfg || !cfg.days) return "";

    var now = ahoraAR();
    var nombres = [
      "domingo",
      "lunes",
      "martes",
      "miércoles",
      "jueves",
      "viernes",
      "sábado"
    ];

    for (var k = 0; k <= 7; k++) {
      var d = (now.day + k) % 7;
      var slots = cfg.days[d] || [];

      for (var i = 0; i < slots.length; i++) {
        var from = Number(slots[i].from.slice(0, 2)) * 60 +
          Number(slots[i].from.slice(3, 5));

        if (k > 0 || from > now.min) {
          var cuando = k === 0
            ? "hoy"
            : k === 1
              ? "mañana"
              : "el " + nombres[d];

          return cuando + " " + slots[i].from;
        }
      }
    }

    return "";
  }

  function marcarHoy() {
    var hoy = String(ahoraAR().day);

    document.querySelectorAll(".hrow").forEach(function (el) {
      el.classList.toggle(
        "hoy",
        el.getAttribute("data-d").split(",").indexOf(hoy) > -1
      );
    });
  }

  function renderBar() {
    var c = calcularTotales();
    var n = S.cart.length;
    var kg = S.cart.reduce(function (a, l) {
      return a + l.n;
    }, 0);

    var abierto = horarioPedidosAbierto();

    var cnt = $("#cnt");
    var barCount = $("#barCount");
    var barTxt = $("#barTxt");
    var barTot = $("#barTot");
    var bottomNav = $(".bottom-nav");
    var pill = $("#openPill");

    if (cnt) cnt.textContent = n;
    if (barCount) barCount.textContent = n;

    if (barTxt) {
      barTxt.innerHTML = esc("Programá tu retiro · " + kg + " kg") +
        (abierto
          ? ""
          : '<small class="bn-sub">' +
            esc(mensajeHorarioPedidos()).replace(/\n/g, "<br>") +
            "</small>");
    }

    if (barTot) barTot.textContent = money(c.total);
    if (bottomNav) bottomNav.hidden = n === 0 || S.open;

    if (pill) {
      pill.innerHTML = abierto
        ? "Abierto ahora"
        : esc(mensajeHorarioPedidos()).replace(/\n/g, "<br>");

      pill.classList.toggle("off", !abierto);
    }

    marcarHoy();
  }

  function refrescar() {
    renderLista();
    renderBar();

    if (S.open) {
      renderPanel();
    }
  }

  var STEPS = ["Tu carrito", "Programá tu retiro", "Resumen"];

  function totHtml(c) {
    var h = '<div class="tot"><div class="row"><span>Subtotal</span><span>' +
      money(c.sub) + "</span></div>";

    h += '<div class="row t"><span>Total</span><b>' +
      money(c.total) + "</b></div></div>";

    return h;
  }

  function itemsHtml(c, edit) {
    if (!edit) {
      return c.L.map(function (x) {
        return '<div class="row"><span>' + esc(x.txt) + " · " + esc(x.q) +
          "</span><b>" + money(x.m) + "</b></div>";
      }).join("");
    }

    return c.L.map(function (x) {
      return '<div class="cart-item">' +
        '<div class="ci-top">' +
        '<div class="ci-info"><b>' + esc(x.txt) + '</b></div>' +
        '<b class="ci-price">' + money(x.m) + '</b>' +
        '</div>' +
        '<div class="ci-actions">' +
        '<div class="st">' +
        '<button type="button" data-a="line" data-i="' + x.idx +
        '" data-d="-1" aria-label="Restar">−</button>' +
        '<span>' + esc(x.q) + '</span>' +
        '<button type="button" data-a="line" data-i="' + x.idx +
        '" data-d="1" aria-label="Sumar">+</button>' +
        '</div>' +
        '<button type="button" class="ci-del" data-a="del" data-i="' + x.idx +
        '" aria-label="Quitar ' + esc(x.txt) + ' del pedido">' +
        IC.trash + 'Quitar</button>' +
        '</div></div>';
    }).join("");
  }

  var NOMBRES_DIA = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
  var NOMBRES_MES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

  function etiquetaDia(fecha) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha || "")) return "";
    var p = fecha.split("-").map(Number);
    var d = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
    return NOMBRES_DIA[d.getUTCDay()] + " " + p[2] + "/" + String(p[1]).padStart(2, "0");
  }

  function stepBar(n) {
    return '<div class="stepbar" aria-hidden="true"><i class="on"></i><i class="' +
      (n >= 2 ? "on" : "") + '"></i></div>' +
      '<p class="steps">Paso ' + n + " de 2</p>";
  }

  function sumRow(label, value) {
    return "<div><span>" + esc(label) + "</span><b>" + esc(value) + "</b></div>";
  }

  function waUrl(id, c) {
    var f = S.f;
    var t = [
      "*NUEVO PEDIDO · MIGAJA*",
      "*Pedido:* " + id,
      "",
      "*Cliente:* " + f.nombre,
      "",
      "*RETIRO*",
      "Dirección: " + CONFIG.direccionRetiro,
      "Día: " + f.fechaRetiro.split("-").reverse().join("/"),
      "Horario: " + f.horaRetiro + " hs.",
      "",
      "*PEDIDO*"
    ];

    c.L.forEach(function (x) {
      t.push("• " + x.q + " de " + x.txt + " — " + money(x.m));
    });

    t.push("", "*TOTAL: " + money(c.total) + "*", "", "*PAGO*", "Método: " + f.pago);

    if (f.pago === "Transferencia") {
      t.push(
        "Alias: " + CONFIG.alias,
        "Titular: " + CONFIG.titular,
        "Enviá el comprobante por este medio."
      );
    } else {
      t.push("Abonás en efectivo al retirar el pedido.");
    }

    if (f.obs.trim()) t.push("", "*OBSERVACIONES*", f.obs.trim());

    t.push("", "*ESTADO*", "Pedido registrado. Pendiente de confirmación.", "", "*Gracias por elegir Migaja.*");

    return "https://wa.me/" + CONFIG.whatsapp +
      "?text=" + encodeURIComponent(t.join("\n"));
  }

  function fechaLocalAR(offset) {
    var cfg = CONFIG.orderHours || {};
    var parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: cfg.timezone || "America/Argentina/Buenos_Aires",
      year: "numeric", month: "2-digit", day: "2-digit"
    }).formatToParts(new Date());
    var v = {};
    parts.forEach(function (p) { v[p.type] = p.value; });
    var base = new Date(Date.UTC(Number(v.year), Number(v.month) - 1, Number(v.day)));
    base.setUTCDate(base.getUTCDate() + (offset || 0));
    return base.getUTCFullYear() + "-" + String(base.getUTCMonth() + 1).padStart(2, "0") + "-" + String(base.getUTCDate()).padStart(2, "0");
  }

  function fechaValidaRetiro(fecha) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha || "")) return false;
    var p = fecha.split("-").map(Number);
    var d = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
    if (d.getUTCFullYear() !== p[0] || d.getUTCMonth() !== p[1] - 1 || d.getUTCDate() !== p[2]) return false;
    var dia = d.getUTCDay();
    var cfg = CONFIG.schedule && CONFIG.schedule.pickup;
    if (!cfg || cfg.days.indexOf(dia) < 0) return false;
    var hoy = fechaLocalAR(0);
    var max = fechaLocalAR(Number(CONFIG.schedule.daysAhead || 14));
    if (fecha < hoy || fecha > max) return false;
    return (CONFIG.schedule.blocked || []).indexOf(fecha) < 0;
  }

  function opcionesFechasRetiro() {
    var cfg = CONFIG.schedule || {};
    var dias = cfg.pickup && cfg.pickup.days || [1, 2, 3, 4, 5, 6];
    var nombres = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
    var opciones = [];
    for (var i = 0; i <= Number(cfg.daysAhead || 14); i++) {
      var fecha = fechaLocalAR(i);
      var p = fecha.split("-").map(Number);
      var d = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
      if (dias.indexOf(d.getUTCDay()) < 0 || (cfg.blocked || []).indexOf(fecha) > -1) continue;
      opciones.push({ value: fecha, label: nombres[d.getUTCDay()] + " " + p[2] + "/" + String(p[1]).padStart(2, "0") });
    }
    return opciones;
  }

  function opcionesHorasRetiro(fecha) {
    var cfg = CONFIG.schedule || {};
    var pickup = cfg.pickup || {};
    var slots = pickup.slots || [{ from: "10:00", to: "22:00" }];
    var paso = Number(cfg.slotMinutes || 30);
    var minimo = Date.now() + Number(cfg.leadHours || 2) * 60 * 60 * 1000;
    var fechaHoy = fechaLocalAR(0);
    var ahora = new Date();
    var partes = new Intl.DateTimeFormat("en-CA", { timeZone: cfg.timezone || "America/Argentina/Buenos_Aires", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(ahora);
    var horaAR = {};
    partes.forEach(function (p) { horaAR[p.type] = p.value; });
    var minHoy = Number(horaAR.hour) * 60 + Number(horaAR.minute);
    var earliest = fecha === fechaHoy ? Math.ceil((minHoy + Number(cfg.leadHours || 2) * 60) / paso) * paso : 0;
    var out = [];
    slots.forEach(function (slot) {
      var desde = Number(slot.from.slice(0, 2)) * 60 + Number(slot.from.slice(3, 5));
      var hasta = Number(slot.to.slice(0, 2)) * 60 + Number(slot.to.slice(3, 5));
      for (var min = desde; min < hasta; min += paso) {
        if (fecha === fechaHoy && min < earliest) continue;
        var hh = String(Math.floor(min / 60)).padStart(2, "0");
        var mm = String(min % 60).padStart(2, "0");
        out.push(hh + ":" + mm);
      }
    });
    return out;
  }

  function renderSelectorRetiro() {
    var hoy = fechaLocalAR(0);
    var disponibles = {};
    var meses = [];

    opcionesFechasRetiro().forEach(function (x) {
      if (!opcionesHorasRetiro(x.value).length) return;

      disponibles[x.value] = true;

      var ym = x.value.slice(0, 7);
      if (meses.indexOf(ym) < 0) meses.push(ym);
    });

    var h = '<div class="pickup-schedule"><h3>¿Cuándo pasás a retirar?</h3>';

    if (!meses.length) {
      return h + '<p class="cal-empty">No hay días disponibles para retirar por ahora.</p></div>';
    }

    if (S.f.fechaRetiro && !disponibles[S.f.fechaRetiro]) S.f.fechaRetiro = "";

    var fecha = S.f.fechaRetiro;
    var horas = fecha ? opcionesHorasRetiro(fecha) : [];

    if (S.f.horaRetiro && horas.indexOf(S.f.horaRetiro) < 0) S.f.horaRetiro = "";

    S.calIdx = Math.max(0, Math.min(S.calIdx || 0, meses.length - 1));

    var ym = meses[S.calIdx];
    var y = Number(ym.slice(0, 4));
    var m = Number(ym.slice(5, 7)) - 1;
    var primero = (new Date(Date.UTC(y, m, 1)).getUTCDay() + 6) % 7;
    var total = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();

    h += '<div class="cal"><div class="cal-head">' +
      '<button type="button" class="cal-nav" data-a="mes" data-v="-1" aria-label="Mes anterior"' +
      (S.calIdx <= 0 ? " disabled" : "") + ">" + IC.left + "</button>" +
      "<b>" + NOMBRES_MES[m] + " " + y + "</b>" +
      '<button type="button" class="cal-nav" data-a="mes" data-v="1" aria-label="Mes siguiente"' +
      (S.calIdx >= meses.length - 1 ? " disabled" : "") + ">" + IC.right + "</button>" +
      "</div>";

    h += '<div class="cal-grid">';

    ["Lu", "Ma", "Mi", "Ju", "Vi", "Sá", "Do"].forEach(function (d) {
      h += '<span class="cal-dow">' + d + "</span>";
    });

    for (var i = 0; i < primero; i++) h += "<span></span>";

    for (var d = 1; d <= total; d++) {
      var key = y + "-" + String(m + 1).padStart(2, "0") + "-" + String(d).padStart(2, "0");

      h += '<button type="button" class="cal-day' +
        (key === fecha ? " on" : "") +
        (key === hoy ? " today" : "") +
        '" data-a="dia" data-v="' + key + '"' +
        (disponibles[key] ? "" : " disabled") +
        (key === fecha ? ' aria-pressed="true"' : "") +
        ">" + d + "</button>";
    }

    h += "</div></div>";

    if (fecha) {
      h += '<p class="cal-label">Horario de retiro</p><div class="hours">' +
        horas.map(function (x) {
          return '<button type="button" class="hour' +
            (S.f.horaRetiro === x ? " on" : "") +
            '" data-a="hora" data-v="' + x + '"' +
            (S.f.horaRetiro === x ? ' aria-pressed="true"' : "") +
            ">" + x + "</button>";
        }).join("") + "</div>";
    } else {
      h += '<p class="cal-hint">Elegí un día para ver los horarios disponibles.</p>';
    }

    if (fecha && S.f.horaRetiro) {
      h += '<div class="cal-sel">Retiro: ' + esc(etiquetaDia(fecha)) +
        " · " + esc(S.f.horaRetiro) + " hs.</div>";
    }

    h += "<small>Retiros de lunes a sábado, de 10:00 a 22:00. Programá con al menos " +
      Number((CONFIG.schedule || {}).leadHours || 2) +
      " horas de anticipación.</small></div>";

    return h;
  }

  function validar(step) {
    var f = S.f;
    var c = calcularTotales();

    if (!horarioPedidosAbierto()) {
      return mensajeHorarioPedidos();
    }

    if (step === 0 && !c.L.length) {
      return "Tu carrito está vacío.";
    }

    if (step === 1) {
      if (!f.nombre.trim()) return "Escribí tu nombre y apellido.";
      if (!fechaValidaRetiro(f.fechaRetiro)) return "Elegí un día válido para retirar el pedido.";
      if (opcionesHorasRetiro(f.fechaRetiro).indexOf(f.horaRetiro) < 0) return "Elegí un horario disponible para retirar el pedido.";

    }

    return "";
  }

  function renderPanel() {
    var pb = $("#pb");
    if (!pb) return;

    var pt = $("#pt");
    var f = S.f;
    var c = calcularTotales();
    var h = "";

    if (pt) {
      pt.textContent = S.done ? "Pedido listo" : STEPS[S.step];
    }

    if (S.done) {
      h = "<p><b>" + esc(S.done.id) + "</b></p>" +
        "<p>El pedido fue registrado en el sistema. Abrí WhatsApp y tocá <b>Enviar</b> para comunicarlo al negocio. La confirmación comercial queda pendiente.</p>" +
        '<a class="btn y" target="_blank" rel="noopener" href="' +
        esc(S.done.url) + '">Abrir WhatsApp</a> ' +
        '<button type="button" class="btn r" data-a="fin">Volver al catálogo</button>';

    } else if (S.step === 0) {
      if (!c.L.length) {
        h = '<p>Tu carrito está vacío.</p>' +
          '<button type="button" class="btn y" data-a="fin">Explorar productos</button>';
      } else {
        h = itemsHtml(c, true) + totHtml(c) +
          '<button type="button" class="btn r btn-block" data-a="next">Finalizar pedido</button>' +
          '<div class="nav2">' +
          '<button type="button" class="btn o" data-a="fin">Seguir comprando</button>' +
          '<button type="button" class="btn danger' + (S.confirmVaciar ? " confirm" : "") +
          '" data-a="vaciar">' + IC.trash +
          (S.confirmVaciar ? "¿Seguro?" : "Vaciar carrito") + '</button>' +
          '</div>';
      }

    } else if (S.step === 1) {
      h = stepBar(S.step);

      h += '<label class="fld">Nombre y apellido<input data-f="nombre" autocomplete="name" value="' +
        esc(f.nombre) + '"></label>';

      h += '<div class="pickup-card">' +
        '<span class="pickup-card-label">MODALIDAD DE COMPRA</span>' +
        '<h3>Retiro en nuestro punto de venta</h3>' +
        '<p><b>' + esc(CONFIG.direccionRetiro) + '</b></p>' +
        '<p>' + esc(CONFIG.condicionesRetiro) + '</p>' +
        '</div>';

      h += renderSelectorRetiro();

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
        h += '<div class="box">Pago en efectivo al retirar el pedido.</div>';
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
      h = stepBar(S.step);

      h += '<div class="sum">' +
        sumRow("A nombre de", f.nombre) +
        sumRow("Retiro en", CONFIG.direccionRetiro) +
        sumRow("Día", etiquetaDia(f.fechaRetiro)) +
        sumRow("Horario", f.horaRetiro + " hs.") +
        sumRow("Pago", f.pago) +
        (f.obs ? sumRow("Observaciones", f.obs) : "") +
        "</div>" + itemsHtml(c, false);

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
        esc(mensajeHorarioPedidos()).replace(/\n/g, "<br>") +
        "</div>" + h;
    }

    pb.innerHTML = h;
  }

  function abrir(v) {
    S.open = v;

    var ov = $("#ov");
    if (ov) ov.hidden = !v;

    if (v) {
      renderPanel();

      var x = $("#x");
      if (x) x.focus();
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

      var err = $("#err");
      if (err) err.textContent = m;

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
        p_cliente_telefono: "",
        p_metodo_pago: S.f.pago,
        p_modalidad: S.f.modo,
        p_observaciones: [
          "Retiro programado: " + S.f.fechaRetiro.split("-").reverse().join("/") + " a las " + S.f.horaRetiro + " hs.",
          S.f.obs.trim()
        ].filter(Boolean).join("\n"),
        p_direccion: direccion,
        p_zona: zonaEntrega,
        p_detalles: detallesArray
      });

      if (resultado.error) throw new Error(resultado.error.message);

      var data = resultado.data;

      if (!data || data.exito !== true || !data.pedido_id) {
        throw new Error("Supabase no devolvió una confirmación válida del pedido.");
      }

      var id = data.pedido_id;
      c.env = 0;
      c.total = Number(data.total);
      c.sub = c.total;

      if (!Number.isFinite(c.total)) {
        throw new Error("Supabase devolvió importes inválidos.");
      }

      var url = waUrl(id, c);

      if (popup && !popup.closed) popup.location.href = url;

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

      if (popup && !popup.closed) popup.close();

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
    var i = Number(b.getAttribute("data-i"));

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
        Number(b.getAttribute("data-d"))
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
      if (l) add(l.t, l.id, l.op, Number(b.getAttribute("data-d")));

    } else if (a === "del") {
      var item = S.cart[i];

      if (item) {
        S.cart.splice(i, 1);
        save();
        refrescar();
        toast("Producto eliminado");
      }

    } else if (a === "vaciar") {
      if (!S.confirmVaciar) {
        S.confirmVaciar = true;
        renderPanel();

        clearTimeout(S.confirmVaciarTimer);
        S.confirmVaciarTimer = setTimeout(function () {
          S.confirmVaciar = false;
          if (S.open && !S.done && S.step === 0) renderPanel();
        }, 3500);

      } else {
        clearTimeout(S.confirmVaciarTimer);
        S.confirmVaciar = false;
        S.cart = [];
        save();
        refrescar();
      }

    } else if (a === "mes") {
      S.calIdx = (S.calIdx || 0) + Number(v);
      renderPanel();

    } else if (a === "dia") {
      if (fechaValidaRetiro(v)) {
        S.f.fechaRetiro = v;
        S.f.horaRetiro = "";
        renderPanel();
      }

    } else if (a === "hora") {
      if (opcionesHorasRetiro(S.f.fechaRetiro).indexOf(v) > -1) {
        S.f.horaRetiro = v;
        renderPanel();
      }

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

  var pb = $("#pb");

  if (pb) {
    pb.addEventListener("input", function (e) {
      var k = e.target.getAttribute("data-f");

      if (k && e.target.tagName !== "SELECT") {
        S.f[k] = e.target.value;
      }
    });

    pb.addEventListener("change", function (e) {
      var k = e.target.getAttribute("data-f");

      if (k && e.target.tagName === "SELECT") {
        S.f[k] = e.target.value;
        if (k === "fechaRetiro") S.f.horaRetiro = "";
        renderPanel();
      }
    });
  }

  var cartBtn = $("#cartBtn");
  if (cartBtn) {
    cartBtn.addEventListener("click", function () {
      S.step = 0;
      S.done = null;
      S.error = "";
      abrir(true);
    });
  }

  var barBtn = $("#barBtn");
  if (barBtn) {
    barBtn.addEventListener("click", function () {
      S.step = 0;
      S.done = null;
      S.error = "";
      abrir(true);
    });
  }

  var closeBtn = $("#x");
  if (closeBtn) {
    closeBtn.addEventListener("click", function () {
      abrir(false);
    });
  }

  var ov = $("#ov");
  if (ov) {
    ov.addEventListener("click", function (e) {
      if (e.target === this) abrir(false);
    });
  }

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && S.open) abrir(false);
  });

  var ic = $("#ic");
  if (ic) ic.innerHTML = IC.cart;

  if (closeBtn) closeBtn.innerHTML = IC.x;

  var heroImg = $("#heroImg");
  if (heroImg) {
    heroImg.addEventListener("error", function () {
      this.remove();
    });
  }

  depurar();
  renderChips();
  renderInfo();
  refrescar();

  cargarEstadoLocal();
  setInterval(cargarEstadoLocal, 20000);

  setInterval(renderBar, 60000);

  cargarProductos();

})();
