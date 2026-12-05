
const SUPABASE_URL = "https://ynncndundoooinkdrtiw.supabase.co";
const SUPABASE_KEY = "sb_publishable_kSu1cHcql8zIEd-oxqOngA_CI908kyy";

const CONFIG = {
  brandName: "Migaja",
  whatsapp: "5491173537313",
  telefono: "11 7353-7313",
  phone: "11 7353-7313",

  pagos: ["Transferencia", "Efectivo"],
  paymentMethods: ["Transferencia", "Efectivo"],

  alias: "migaja.com.ar",
  titular: "Pedro Javier Higuera Marin",

  direccionRetiro: "Av. Obispo Jorge Novak 2076",
  condicionesRetiro: "Retiro sin cargo. Coordiná el horario al confirmar el pedido.",

  envio: {
    habilitado: true,
    zonas: [
      {
        nombre: "La Esmeralda",
        costo: 1500,
        minAmount: 0
      },
      {
        nombre: "Villa Vatteone",
        costo: 1500,
        minAmount: 0
      },
      {
        nombre: "San Jorge",
        costo: 1500,
        minAmount: 0
      }
    ]
  },

  hoursText: "Lun a Sáb: 10:00–14:00 y 17:00–20:00 | Dom: Cerrado",

  orderHours: {
    timezone: "America/Argentina/Buenos_Aires",
    days: {
      1: [
        { from: "10:00", to: "14:00" },
        { from: "17:00", to: "20:00" }
      ],
      2: [
        { from: "10:00", to: "14:00" },
        { from: "17:00", to: "20:00" }
      ],
      3: [
        { from: "10:00", to: "14:00" },
        { from: "17:00", to: "20:00" }
      ],
      4: [
        { from: "10:00", to: "14:00" },
        { from: "17:00", to: "20:00" }
      ],
      5: [
        { from: "10:00", to: "14:00" },
        { from: "17:00", to: "20:00" }
      ],
      6: [
        { from: "10:00", to: "14:00" },
        { from: "17:00", to: "20:00" }
      ]
    }
  },

  storageNote: "Mantené las milanesas refrigeradas y freílas bien antes de consumirlas.",

  schedule: {
    pickup: {
      days: [1, 2, 3, 4, 5, 6],
      slots: [
        { from: "10:00", to: "14:00" },
        { from: "17:00", to: "20:00" }
      ]
    },
    delivery: {
      days: [1, 2, 3, 4, 5, 6],
      slots: [
        { from: "10:00", to: "14:00" },
        { from: "17:00", to: "20:00" }
      ]
    },
    leadHours: 2,
    daysAhead: 14,
    blocked: []
  }
};

const PRODUCTOS = [
  {
    id: "clasica",
    nombre: "Clásica",
    categoria: "Clásicas",
    descripcion: "Milanesa de pollo casera.",
    precio: 7000,
    foto: "assets/img/clasica.webp",
    venta: {
      unidad: "kg",
      etiqueta: "el kilo"
    },
    opciones: ["Con sal", "Sin sal"],
    disponible: true
  },
  {
    id: "crispy",
    nombre: "Crispy",
    categoria: "Crispy",
    descripcion: "Milanesa de pollo crispy.",
    precio: 9000,
    foto: "assets/img/crispy.webp",
    venta: {
      unidad: "kg",
      etiqueta: "el kilo"
    },
    opciones: ["Única"],
    disponible: true
  },
  {
    id: "semillas",
    nombre: "Semillas",
    categoria: "Semillas",
    descripcion: "Milanesa de pollo con semillas saborizadas.",
    precio: 9000,
    foto: "assets/img/semillas.webp",
    venta: {
      unidad: "kg",
      etiqueta: "el kilo"
    },
    opciones: ["Única"],
    disponible: true
  },
  {
    id: "nuggets",
    nombre: "Nuggets",
    categoria: "Nuggets",
    descripcion: "Nuggets de pollo.",
    precio: 10000,
    foto: "assets/img/nuggets.webp",
    venta: {
      unidad: "kg",
      etiqueta: "el kilo"
    },
    opciones: ["Única"],
    disponible: true
  },
  {
    id: "rellena",
    nombre: "Rellena",
    categoria: "Rellenas",
    descripcion: "Milanesa de pollo rellena.",
    precio: 12000,
    foto: "assets/img/rellena_jq.webp",
    fotos_opciones: {
      "De Jamón y Queso": "assets/img/rellena_jq.webp",
      "De Espinaca y Ricota": "assets/img/rellena_er.webp"
    },
    venta: {
      unidad: "kg",
      etiqueta: "el kilo"
    },
    opciones: [
      "De jamón y queso",
      "De espinaca y ricota"
    ],
    disponible: true
  }
];
