import { useState, useEffect, useRef } from "react";
import { supabase } from "./supabase";

// ── Formato de moneda y fecha ──────────────────────────────────────────────
const fmt = (n) => new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", minimumFractionDigits: 0 }).format(n || 0);
const getHoy = () => new Date();
const fechaISO = () => {
  const d = getHoy();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

// ── Sonidos suaves (Web Audio, sin archivos externos) ──────────────────────
const AudioCtx = window.AudioContext || window.webkitAudioContext;
let _ctx = null;
const getCtx = () => { if (!_ctx && AudioCtx) _ctx = new AudioCtx(); return _ctx; };
const nota = (ctx, freq, t0, dur, vol) => {
  try {
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.type = "sine"; o.frequency.value = freq;
    o.connect(g); g.connect(ctx.destination);
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    o.start(t0); o.stop(t0 + dur + 0.02);
  } catch (e) {}
};
const playSound = (tipo) => {
  try {
    const ctx = getCtx(); if (!ctx) return;
    const now = ctx.currentTime;
    if (tipo === "guardar") { nota(ctx, 660, now, 0.12, 0.08); nota(ctx, 880, now + 0.08, 0.16, 0.09); nota(ctx, 1180, now + 0.16, 0.18, 0.07); }
    else if (tipo === "click") { nota(ctx, 520, now, 0.08, 0.05); }
    else if (tipo === "pagado") { nota(ctx, 784, now, 0.14, 0.08); nota(ctx, 988, now + 0.08, 0.18, 0.08); }
  } catch (e) {}
};

// ── Categorías por defecto (editables desde la app) ────────────────────────
const CAT_ING_DEFAULT = ["Sueldo Unidad de Víctimas", "Pago diario Internet La 52", "Otro ingreso"];
const CAT_GASTO_DEFAULT = ["Vivienda / Arriendo", "Comida", "Servicios (luz, agua, gas, internet)", "Transporte", "Salud", "Ropa", "Ocio / Diversión", "Otro gasto"];

// ── Paleta pastel multicolor ────────────────────────────────────────────────
const PASTEL = { rosa: "#ff9ecd", lavanda: "#c9a6ff", cielo: "#9ee7ff", menta: "#9df0c9", durazno: "#ffc79e", mantequilla: "#ffe08a" };
const PASTEL_LISTA = [PASTEL.rosa, PASTEL.lavanda, PASTEL.cielo, PASTEL.menta, PASTEL.durazno, PASTEL.mantequilla];
const FRASES_EXITO = ["¡Vas muy bien! 🌟", "¡Así se hace! 💖", "¡Sigue así! ✨", "¡Genial! 🎉", "¡Tu plata, tus reglas! 💅", "¡Registrado con éxito! 🌸"];

// ── Acceso a Supabase ───────────────────────────────────────────────────────
const dbGetConfig = async (key) => {
  try { const { data, error } = await supabase.from("config").select("value").eq("key", key).maybeSingle(); if (error || !data) return null; return data.value; }
  catch { return null; }
};
const dbSetConfig = async (key, value) => { try { await supabase.from("config").upsert({ key, value }, { onConflict: "key" }); } catch (e) { console.error(e); } };

const dbGetMovimientos = async () => {
  try {
    const { data, error } = await supabase.from("movimientos").select("*").order("fecha_iso", { ascending: false }).order("creado_en", { ascending: false });
    if (error || !data) return [];
    return data.map(m => ({ id: m.id, tipo: m.tipo, cartera: m.cartera, categoria: m.categoria, monto: Number(m.monto), nota: m.nota || "", fechaISO: m.fecha_iso }));
  } catch (e) { console.error(e); return []; }
};
const dbInsertMovimiento = async (m) => {
  try { const { error } = await supabase.from("movimientos").insert({ id: m.id, tipo: m.tipo, cartera: m.cartera, categoria: m.categoria, monto: m.monto, nota: m.nota || "", fecha_iso: m.fechaISO }); if (error) console.error(error); }
  catch (e) { console.error(e); }
};
const dbDeleteMovimiento = async (id) => { try { await supabase.from("movimientos").delete().eq("id", id); } catch (e) {} };

const dbGetCompromisos = async () => {
  try {
    const { data, error } = await supabase.from("compromisos").select("*").order("creado_en", { ascending: true });
    if (error || !data) return [];
    return data.map(c => ({
      id: c.id, tipo: c.tipo, nombre: c.nombre, dia: c.dia, valor: Number(c.valor || 0), cartera: c.cartera || "", nota: c.nota || "",
      pagado: !!c.pagado, pagadoMes: c.pagado_mes || null,
      saldoPendiente: c.saldo_pendiente != null ? Number(c.saldo_pendiente) : null,
      valorTotal: c.valor_total != null ? Number(c.valor_total) : null,
    }));
  } catch (e) { console.error(e); return []; }
};
const dbUpsertCompromiso = async (c) => {
  try {
    await supabase.from("compromisos").upsert({
      id: c.id, tipo: c.tipo, nombre: c.nombre, dia: c.dia || null, valor: c.valor || 0, cartera: c.cartera || "", nota: c.nota || "",
      pagado: !!c.pagado, pagado_mes: c.pagadoMes || null, saldo_pendiente: c.saldoPendiente, valor_total: c.valorTotal,
    }, { onConflict: "id" });
  } catch (e) { console.error(e); }
};
const dbDeleteCompromiso = async (id) => { try { await supabase.from("compromisos").delete().eq("id", id); } catch (e) {} };

// ── Estilos globales pastel (inyectados una sola vez) ──────────────────────
function EstilosGlobales() {
  return (
    <style>{`
      body {
        background: linear-gradient(135deg, #ffe3f1 0%, #ece0ff 25%, #dff5ff 50%, #fff6da 75%, #ffe3f1 100%);
        background-size: 400% 400%;
        animation: gradientShift 25s ease infinite;
        min-height: 100vh;
      }
      @keyframes gradientShift { 0%{background-position:0% 50%} 50%{background-position:100% 50%} 100%{background-position:0% 50%} }
      @keyframes fadeInUp { from{opacity:0; transform:translateY(12px);} to{opacity:1; transform:translateY(0);} }
      @keyframes popIn { 0%{transform:scale(0.7); opacity:0;} 60%{transform:scale(1.05);opacity:1;} 100%{transform:scale(1);opacity:1;} }
      @keyframes floatUp { 0%{transform:translateY(0);opacity:1;} 100%{transform:translateY(-40px);opacity:0;} }
      .card-bonita { border:none !important; border-radius:22px !important; box-shadow:0 6px 20px rgba(160,120,200,0.14); animation:fadeInUp .45s ease; transition:transform .2s ease, box-shadow .2s ease; }
      .card-bonita:hover { transform:translateY(-3px); box-shadow:0 12px 28px rgba(160,120,200,0.2); }
      .navbar-bonita { background: linear-gradient(120deg, #ff9ecd, #c9a6ff 55%, #9ee7ff); box-shadow:0 4px 16px rgba(190,140,220,0.3); }
      .nav-pills-bonito .nav-link { border-radius:16px; color:#8a5a9c; font-weight:600; }
      .nav-pills-bonito .nav-link.active { background: linear-gradient(120deg, #ff9ecd, #c9a6ff); color:#fff !important; box-shadow:0 4px 12px rgba(200,140,220,0.4); }
      .btn-bonito-primary { background:linear-gradient(120deg,#ff9ecd,#c9a6ff); border:none; color:#fff; font-weight:700; border-radius:14px; transition:transform .15s ease; }
      .btn-bonito-primary:hover { transform:scale(1.03); color:#fff; }
      .btn-bonito-outline { border:2px solid #d9b8ec; color:#8a5a9c; font-weight:600; border-radius:14px; background:#fff; }
      .btn-bonito-outline:hover { background:#fbeeff; color:#8a5a9c; }
      .form-control, .form-select { border-radius:12px !important; border:1.5px solid #f0d9ee !important; }
      .form-control:focus, .form-select:focus { border-color:#c9a6ff !important; box-shadow:0 0 0 .2rem rgba(201,166,255,0.25) !important; }
      .progress { border-radius:8px !important; background:#f3e9fb !important; }
      .progress-bar { border-radius:8px !important; }
      .badge-bonito { background:#fbeeff; color:#8a5a9c; border:1px solid #f0d9ee; }
      .toast-exito { animation: popIn .35s ease, floatUp .6s ease 1.4s forwards; }
      .titulo-seccion { font-family:'Baloo 2', 'Quicksand', sans-serif; font-weight:700; color:#8a5a9c; }
    `}</style>
  );
}

// ── Gráficos simples en SVG puro ────────────────────────────────────────────
function DonutChart({ data, size = 160 }) {
  const positivos = data.filter(d => d.value > 0);
  const total = positivos.reduce((a, b) => a + b.value, 0);
  if (total <= 0) return <div className="text-muted small text-center py-3">Aún no hay saldos positivos para graficar.</div>;
  const radius = size / 2 - 16;
  const circumference = 2 * Math.PI * radius;
  let acumulado = 0;
  const segmentos = positivos.map((d, i) => {
    const frac = d.value / total;
    const dash = frac * circumference;
    const seg = { ...d, dash, offset: -acumulado * circumference, color: d.color || PASTEL_LISTA[i % PASTEL_LISTA.length] };
    acumulado += frac;
    return seg;
  });
  return (
    <div className="d-flex align-items-center gap-4 flex-wrap">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="flex-shrink-0">
        <g transform={`translate(${size / 2},${size / 2}) rotate(-90)`}>
          <circle r={radius} fill="none" stroke="#f3e9fb" strokeWidth={20} />
          {segmentos.map((s, i) => (
            <circle key={i} r={radius} fill="none" stroke={s.color} strokeWidth={20} strokeLinecap="round"
              strokeDasharray={`${s.dash} ${circumference - s.dash}`} strokeDashoffset={s.offset} />
          ))}
        </g>
      </svg>
      <div className="d-flex flex-column gap-2">
        {segmentos.map((s, i) => (
          <div key={i} className="d-flex align-items-center gap-2 small">
            <span style={{ width: 12, height: 12, borderRadius: 4, background: s.color, display: "inline-block", flexShrink: 0 }} />
            <span className="text-body-secondary">{s.label}</span>
            <span className="fw-bold ms-auto" style={{ color: "#8a5a9c" }}>{fmt(s.value)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function BarrasCategoria({ data, color = PASTEL.rosa }) {
  const max = Math.max(...data.map(d => d.value), 1);
  if (data.length === 0) return <div className="text-muted small text-center py-3">Sin datos para graficar.</div>;
  return (
    <div className="d-flex flex-column gap-2">
      {data.map((d, i) => (
        <div key={i}>
          <div className="d-flex justify-content-between small mb-1">
            <span className="text-body-secondary">{d.label}</span>
            <span className="fw-bold" style={{ color: "#8a5a9c" }}>{fmt(d.value)}</span>
          </div>
          <div className="progress" style={{ height: 12 }}>
            <div className="progress-bar" style={{ width: `${(d.value / max) * 100}%`, background: PASTEL_LISTA[i % PASTEL_LISTA.length] }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function BarrasMeses({ data }) {
  const max = Math.max(...data.flatMap(d => [d.ingreso, d.gasto]), 1);
  const nombreMes = (ym) => { const [y, m] = ym.split("-"); return new Date(Number(y), Number(m) - 1, 1).toLocaleDateString("es-CO", { month: "short" }); };
  return (
    <div>
      <div className="d-flex gap-2 align-items-end" style={{ height: 130 }}>
        {data.map((d, i) => (
          <div key={i} className="flex-fill d-flex flex-column align-items-center gap-2">
            <div className="d-flex gap-1 align-items-end justify-content-center" style={{ height: 100, width: "100%" }}>
              <div title={`Ingresó: ${fmt(d.ingreso)}`} style={{ width: 12, height: `${Math.max(2, (d.ingreso / max) * 100)}%`, background: PASTEL.menta, borderRadius: "6px 6px 0 0" }} />
              <div title={`Gastó: ${fmt(d.gasto)}`} style={{ width: 12, height: `${Math.max(2, (d.gasto / max) * 100)}%`, background: PASTEL.rosa, borderRadius: "6px 6px 0 0" }} />
            </div>
            <span className="small text-muted text-capitalize">{nombreMes(d.mes)}</span>
          </div>
        ))}
      </div>
      <div className="d-flex gap-3 justify-content-center mt-2 small text-muted">
        <span><span style={{ width: 10, height: 10, borderRadius: 3, background: PASTEL.menta, display: "inline-block", marginRight: 5 }} />Ingresó</span>
        <span><span style={{ width: 10, height: 10, borderRadius: 3, background: PASTEL.rosa, display: "inline-block", marginRight: 5 }} />Gastó</span>
      </div>
    </div>
  );
}

function LineaEvolucion({ data }) {
  // data: [{mes, valor}] — línea de evolución del total en cuentas
  const vals = data.map(d => d.valor);
  const min = Math.min(...vals, 0), max = Math.max(...vals, 1);
  const rango = max - min || 1;
  const w = 300, h = 110, pad = 10;
  const puntos = data.map((d, i) => {
    const x = pad + (i / (data.length - 1 || 1)) * (w - pad * 2);
    const y = h - pad - ((d.valor - min) / rango) * (h - pad * 2);
    return `${x},${y}`;
  });
  const nombreMes = (ym) => { const [y, m] = ym.split("-"); return new Date(Number(y), Number(m) - 1, 1).toLocaleDateString("es-CO", { month: "short" }); };
  return (
    <div>
      <svg width="100%" height={h + 24} viewBox={`0 0 ${w} ${h + 24}`} preserveAspectRatio="xMidYMid meet">
        <defs>
          <linearGradient id="lineaGrad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={PASTEL.rosa} />
            <stop offset="100%" stopColor={PASTEL.lavanda} />
          </linearGradient>
        </defs>
        <polyline fill="none" stroke="url(#lineaGrad)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" points={puntos.join(" ")} />
        {data.map((d, i) => {
          const [x, y] = puntos[i].split(",").map(Number);
          return <circle key={i} cx={x} cy={y} r="4" fill={PASTEL.lavanda} stroke="white" strokeWidth="1.5" />;
        })}
        {data.map((d, i) => {
          const [x] = puntos[i].split(",").map(Number);
          return <text key={i} x={x} y={h + 16} fontSize="8" textAnchor="middle" fill="#a78bb5" className="text-capitalize">{nombreMes(d.mes)}</text>;
        })}
      </svg>
    </div>
  );
}

// ── Login ────────────────────────────────────────────────────────────────────
function Login({ claveGuardada, onEntrar }) {
  const [clave, setClave] = useState("");
  const [error, setError] = useState("");
  const entrar = () => { if (clave === claveGuardada) onEntrar(); else { setError("Clave incorrecta"); setClave(""); } };
  return (
    <div className="d-flex align-items-center justify-content-center" style={{ minHeight: "100vh" }}>
      <EstilosGlobales />
      <div className="card card-bonita p-4" style={{ maxWidth: 360, width: "100%" }}>
        <div className="text-center mb-3">
          <div className="d-inline-flex align-items-center justify-content-center rounded-circle mb-2"
            style={{ width: 64, height: 64, background: "linear-gradient(135deg,#ff9ecd,#c9a6ff)" }}>
            <i className="bi bi-stars text-white fs-2" />
          </div>
          <h5 className="titulo-seccion mb-0">Finanzas de Jeimy</h5>
          <div className="text-muted small">Privado — solo tú entras aquí 💖</div>
        </div>
        {error && <div className="alert alert-danger py-2 small rounded-4">{error}</div>}
        <label className="form-label small text-muted fw-bold">Clave</label>
        <input type="password" className="form-control mb-3" value={clave} autoFocus
          onChange={e => setClave(e.target.value)} onKeyDown={e => e.key === "Enter" && entrar()} placeholder="****" />
        <button className="btn btn-bonito-primary w-100" onClick={entrar}><i className="bi bi-box-arrow-in-right me-1" />Entrar</button>
      </div>
    </div>
  );
}

// ── App principal ────────────────────────────────────────────────────────────
const SECCIONES = [
  { id: "resumen", label: "Resumen", icon: "bi-speedometer2" },
  { id: "graficas", label: "Gráficas", icon: "bi-bar-chart-fill" },
  { id: "carteras", label: "Carteras", icon: "bi-wallet2" },
  { id: "movimientos", label: "Movimientos", icon: "bi-list-ul" },
  { id: "compromisos", label: "Compromisos", icon: "bi-arrow-repeat" },
  { id: "deudas", label: "Deudas", icon: "bi-exclamation-circle" },
  { id: "ajustes", label: "Ajustes", icon: "bi-gear" },
];

export default function App() {
  const [cargando, setCargando] = useState(true);
  const [logueado, setLogueado] = useState(false);
  const [clave, setClave] = useState("1234");
  const [movimientos, setMovimientos] = useState([]);
  const [compromisos, setCompromisos] = useState([]);
  const [carteras, setCarteras] = useState([]);
  const [categorias, setCategorias] = useState({ ingreso: CAT_ING_DEFAULT, egreso: CAT_GASTO_DEFAULT });
  const [seccion, setSeccion] = useState("resumen");

  useEffect(() => {
    (async () => {
      const cl = await dbGetConfig("clave"); if (cl) setClave(cl);
      const ct = await dbGetConfig("carteras");
      if (ct) { try { setCarteras(JSON.parse(ct)); } catch (e) {} }
      const cat = await dbGetConfig("categorias");
      if (cat) { try { const p = JSON.parse(cat); setCategorias({ ingreso: p.ingreso?.length ? p.ingreso : CAT_ING_DEFAULT, egreso: p.egreso?.length ? p.egreso : CAT_GASTO_DEFAULT }); } catch (e) {} }
      if (sessionStorage.getItem("jeimy_sesion") === "1") setLogueado(true);
      setCargando(false);
    })();
  }, []);

  useEffect(() => {
    if (!logueado) return;
    (async () => { setMovimientos(await dbGetMovimientos()); setCompromisos(await dbGetCompromisos()); })();
  }, [logueado]);

  const entrar = () => { sessionStorage.setItem("jeimy_sesion", "1"); setLogueado(true); };
  const salir = () => { sessionStorage.removeItem("jeimy_sesion"); setLogueado(false); };
  const guardarClave = (v) => { setClave(v); dbSetConfig("clave", v); };
  const guardarCarteras = (v) => { setCarteras(v); dbSetConfig("carteras", JSON.stringify(v)); };
  const guardarCategorias = (v) => { setCategorias(v); dbSetConfig("categorias", JSON.stringify(v)); };

  const agregarMovimiento = (m) => { const nuevo = { ...m, id: Date.now(), fechaISO: fechaISO() }; setMovimientos(prev => [nuevo, ...prev]); dbInsertMovimiento(nuevo); };
  const eliminarMovimiento = (id) => { setMovimientos(prev => prev.filter(m => m.id !== id)); dbDeleteMovimiento(id); };
  const guardarCompromiso = (c) => { const esNuevo = !compromisos.some(x => x.id === c.id); setCompromisos(prev => esNuevo ? [...prev, c] : prev.map(x => x.id === c.id ? c : x)); dbUpsertCompromiso(c); };
  const eliminarCompromiso = (id) => { setCompromisos(prev => prev.filter(c => c.id !== id)); dbDeleteCompromiso(id); };

  if (cargando) return (
    <div className="d-flex align-items-center justify-content-center" style={{ minHeight: "100vh" }}>
      <EstilosGlobales />
      <div className="spinner-border" style={{ color: PASTEL.lavanda }} />
    </div>
  );
  if (!logueado) return <Login claveGuardada={clave} onEntrar={entrar} />;

  return (
    <PantallaPrincipal
      movimientos={movimientos} compromisos={compromisos} carteras={carteras} categorias={categorias}
      seccion={seccion} setSeccion={setSeccion} onSalir={salir}
      onAgregarMov={agregarMovimiento} onEliminarMov={eliminarMovimiento}
      onGuardarCompromiso={guardarCompromiso} onEliminarCompromiso={eliminarCompromiso}
      onGuardarCarteras={guardarCarteras} onGuardarCategorias={guardarCategorias}
      clave={clave} onGuardarClave={guardarClave}
    />
  );
}

function PantallaPrincipal({ movimientos, compromisos, carteras, categorias, seccion, setSeccion, onSalir,
  onAgregarMov, onEliminarMov, onGuardarCompromiso, onEliminarCompromiso, onGuardarCarteras, onGuardarCategorias, clave, onGuardarClave }) {

  const [tipo, setTipo] = useState("ingreso");
  const [cartera, setCartera] = useState("");
  const [categoria, setCategoria] = useState(categorias.ingreso[0] || "");
  const [monto, setMonto] = useState("");
  const [nota, setNota] = useState("");
  const [periodo, setPeriodo] = useState("mes");
  const [nuevaCartera, setNuevaCartera] = useState("");
  const [nuevaCategoria, setNuevaCategoria] = useState("");
  const [simCartera, setSimCartera] = useState("");
  const [simMonto, setSimMonto] = useState("");
  const [toast, setToast] = useState(null);

  const [cNombre, setCNombre] = useState(""); const [cDia, setCDia] = useState(1);
  const [cValor, setCValor] = useState(""); const [cCartera, setCCartera] = useState(""); const [cNota, setCNota] = useState("");
  const [dNombre, setDNombre] = useState(""); const [dValorTotal, setDValorTotal] = useState(""); const [dCuota, setDCuota] = useState(""); const [dNota, setDNota] = useState("");
  const [claveActual, setClaveActual] = useState(""); const [claveNueva, setClaveNueva] = useState(""); const [msgClave, setMsgClave] = useState(null);

  const mostrarToast = (sonido = "guardar") => {
    playSound(sonido);
    const frase = FRASES_EXITO[Math.floor(Math.random() * FRASES_EXITO.length)];
    setToast(frase);
    setTimeout(() => setToast(null), 2000);
  };

  const hoyISO = fechaISO();
  const hoyNum = getHoy().getDate();
  const mesActual = hoyISO.slice(0, 7);
  const hace7 = getHoy(); hace7.setDate(hace7.getDate() - 6);
  const hace30 = getHoy(); hace30.setDate(hace30.getDate() - 29);
  const hace7ISO = hace7.toISOString().slice(0, 10);
  const hace30ISO = hace30.toISOString().slice(0, 10);

  const filtrarPeriodo = (m) => {
    if (periodo === "hoy") return m.fechaISO === hoyISO;
    if (periodo === "semana") return m.fechaISO >= hace7ISO;
    if (periodo === "mes") return m.fechaISO >= hace30ISO;
    return true;
  };

  const saldos = {};
  movimientos.forEach(m => { const c = m.cartera || "Sin cartera"; saldos[c] = (saldos[c] || 0) + (m.tipo === "ingreso" ? m.monto : -m.monto); });
  carteras.forEach(c => { if (!(c in saldos)) saldos[c] = 0; });
  const nombresCarteras = Object.keys(saldos);
  const patrimonioCarteras = Object.values(saldos).reduce((a, b) => a + b, 0);
  const deudas = compromisos.filter(c => c.tipo === "deuda");
  const deudaPendiente = deudas.reduce((a, b) => a + (b.saldoPendiente || 0), 0);
  const patrimonioNeto = patrimonioCarteras - deudaPendiente;

  const vistas = movimientos.filter(filtrarPeriodo);
  const ingPeriodo = vistas.filter(m => m.tipo === "ingreso").reduce((a, b) => a + b.monto, 0);
  const gastoPeriodo = vistas.filter(m => m.tipo === "gasto").reduce((a, b) => a + b.monto, 0);
  const libre = ingPeriodo - gastoPeriodo;
  const topGastos = Object.entries(vistas.filter(m => m.tipo === "gasto").reduce((acc, m) => { acc[m.categoria] = (acc[m.categoria] || 0) + m.monto; return acc; }, {})).sort((a, b) => b[1] - a[1]);

  const compromisosMensuales = compromisos.filter(c => c.tipo === "mensual");
  const proximosVencer = compromisosMensuales.filter(c => {
    const pagado = c.pagado && c.pagadoMes === mesActual;
    if (pagado) return false;
    const d = c.dia - hoyNum; const dias = d < 0 ? d + 30 : d;
    return dias <= 5;
  });

  const ultimos6Meses = (() => {
    const meses = [];
    for (let i = 5; i >= 0; i--) { const d = getHoy(); d.setMonth(d.getMonth() - i); meses.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`); }
    return meses;
  })();
  const mesesEvolucion = ultimos6Meses.map(ym => {
    const movs = movimientos.filter(m => m.fechaISO.slice(0, 7) === ym);
    return { mes: ym, ingreso: movs.filter(m => m.tipo === "ingreso").reduce((a, b) => a + b.monto, 0), gasto: movs.filter(m => m.tipo === "gasto").reduce((a, b) => a + b.monto, 0) };
  });
  // Evolución acumulada del total en cuentas, mes a mes (para ver la tendencia del patrimonio)
  const evolucionPatrimonio = (() => {
    const finMes = (ym) => { const [y, m] = ym.split("-").map(Number); return `${y}-${String(m).padStart(2, "0")}-31`; };
    return ultimos6Meses.map(ym => {
      const hasta = finMes(ym);
      const acumulado = movimientos.filter(m => m.fechaISO <= hasta).reduce((a, b) => a + (b.tipo === "ingreso" ? b.monto : -b.monto), 0);
      return { mes: ym, valor: acumulado };
    });
  })();

  const cambiarTipo = (t2) => { setTipo(t2); setCategoria(t2 === "ingreso" ? (categorias.ingreso[0] || "") : (categorias.egreso[0] || "")); };

  const agregarCartera = () => {
    const n = nuevaCartera.trim();
    if (!n || nombresCarteras.some(c => c.toLowerCase() === n.toLowerCase())) { setNuevaCartera(""); return; }
    onGuardarCarteras([...carteras.filter(c => c !== n), n]);
    setNuevaCartera(""); mostrarToast("click");
  };
  const quitarCartera = (nombre) => onGuardarCarteras(carteras.filter(c => c !== nombre));

  const agregarCategoria = () => {
    const v = nuevaCategoria.trim(); if (!v) return;
    const key = tipo === "ingreso" ? "ingreso" : "egreso";
    if (categorias[key].some(c => c.toLowerCase() === v.toLowerCase())) { setNuevaCategoria(""); return; }
    onGuardarCategorias({ ...categorias, [key]: [...categorias[key], v] });
    setCategoria(v); setNuevaCategoria("");
  };
  const quitarCategoria = (cat) => { const key = tipo === "ingreso" ? "ingreso" : "egreso"; onGuardarCategorias({ ...categorias, [key]: categorias[key].filter(c => c !== cat) }); };

  const agregarMov = () => {
    const n = parseFloat(String(monto).replace(/[^0-9.]/g, ""));
    if (!n || n <= 0 || !cartera) return;
    onAgregarMov({ tipo, cartera, categoria, monto: n, nota: nota || "" });
    setMonto(""); setNota(""); mostrarToast("guardar");
  };

  const agregarCompromisoMensual = () => {
    const n = parseFloat(String(cValor).replace(/[^0-9.]/g, ""));
    if (!cNombre.trim() || !n || n <= 0) return;
    onGuardarCompromiso({ id: Date.now(), tipo: "mensual", nombre: cNombre.trim(), dia: cDia || 1, valor: n, cartera: cCartera || "", nota: cNota || "", pagado: false, pagadoMes: null, saldoPendiente: null, valorTotal: null });
    setCNombre(""); setCValor(""); setCCartera(""); setCNota(""); setCDia(1); mostrarToast("guardar");
  };
  const marcarPagado = (c) => { const yaPagado = c.pagado && c.pagadoMes === mesActual; onGuardarCompromiso({ ...c, pagado: !yaPagado, pagadoMes: !yaPagado ? mesActual : null }); playSound("pagado"); };
  const agregarDeuda = () => {
    const total = parseFloat(String(dValorTotal).replace(/[^0-9.]/g, ""));
    const cuota = parseFloat(String(dCuota).replace(/[^0-9.]/g, ""));
    if (!dNombre.trim() || !total || total <= 0 || !cuota || cuota <= 0) return;
    onGuardarCompromiso({ id: Date.now(), tipo: "deuda", nombre: dNombre.trim(), dia: null, valor: cuota, cartera: "", nota: dNota || "", pagado: false, pagadoMes: null, saldoPendiente: total, valorTotal: total });
    setDNombre(""); setDValorTotal(""); setDCuota(""); setDNota(""); mostrarToast("guardar");
  };
  const pagarCuota = (d) => { onGuardarCompromiso({ ...d, saldoPendiente: Math.max(0, (d.saldoPendiente || 0) - d.valor) }); playSound("pagado"); };

  const simN = parseFloat(String(simMonto).replace(/[^0-9.]/g, "")) || 0;
  const saldoSim = simCartera ? (saldos[simCartera] || 0) : 0;
  const simAlcanza = simN > 0 && simCartera && simN <= saldoSim;

  const guardarClaveNueva = () => {
    if (claveActual !== clave) { setMsgClave({ tipo: "error", texto: "La clave actual no es correcta" }); return; }
    if (claveNueva.length < 4) { setMsgClave({ tipo: "error", texto: "La nueva clave debe tener al menos 4 caracteres" }); return; }
    onGuardarClave(claveNueva);
    setMsgClave({ tipo: "ok", texto: "¡Clave actualizada! 💖" });
    setClaveActual(""); setClaveNueva("");
  };

  const PeriodoBtns = () => (
    <div className="btn-group mb-3" role="group">
      {[["hoy", "Hoy"], ["semana", "7 días"], ["mes", "30 días"], ["todo", "Todo"]].map(([k, l]) => (
        <button key={k} className={`btn btn-sm ${periodo === k ? "btn-bonito-primary" : "btn-bonito-outline"}`} onClick={() => setPeriodo(k)}>{l}</button>
      ))}
    </div>
  );

  return (
    <div style={{ minHeight: "100vh" }}>
      <EstilosGlobales />

      {toast && (
        <div className="toast-exito position-fixed top-0 start-50 translate-middle-x mt-3" style={{ zIndex: 2000 }}>
          <div className="px-4 py-2 rounded-pill shadow" style={{ background: "linear-gradient(120deg,#ff9ecd,#c9a6ff)", color: "#fff", fontWeight: 700 }}>
            {toast}
          </div>
        </div>
      )}

      <nav className="navbar navbar-expand-lg navbar-dark navbar-bonita">
        <div className="container-fluid">
          <span className="navbar-brand titulo-seccion text-white"><i className="bi bi-stars me-2" />Finanzas de Jeimy</span>
          <button className="btn btn-sm btn-light rounded-pill fw-bold" onClick={onSalir}><i className="bi bi-box-arrow-right me-1" />Salir</button>
        </div>
      </nav>

      <div className="bg-white border-bottom sticky-top" style={{ top: 0, zIndex: 10 }}>
        <div className="container-fluid">
          <ul className="nav nav-pills nav-pills-bonito py-2 gap-2 flex-nowrap overflow-auto">
            {SECCIONES.map(s => (
              <li className="nav-item" key={s.id}>
                <button className={`nav-link d-flex align-items-center gap-1 ${seccion === s.id ? "active" : ""}`} onClick={() => { setSeccion(s.id); playSound("click"); }}>
                  <i className={`bi ${s.icon}`} /> {s.label}
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="container py-4" style={{ maxWidth: 860 }}>

        {seccion === "resumen" && (<>
          <div className="row g-3 mb-3">
            <div className="col-md-6">
              <div className="card card-bonita h-100 text-center p-3" style={{ background: "linear-gradient(160deg,#fff,#fff4fb)" }}>
                <div className="text-uppercase small fw-bold" style={{ color: "#c186d6" }}>Total en cuentas</div>
                <div className="fs-3 fw-bold" style={{ color: "#8a5a9c" }}>{fmt(patrimonioCarteras)}</div>
                <div className="text-muted small mt-2">Patrimonio neto: <b className={patrimonioNeto >= 0 ? "text-success" : "text-danger"}>{fmt(patrimonioNeto)}</b></div>
                {deudaPendiente > 0 && <div className="text-muted small">Debes: <b className="text-danger">{fmt(deudaPendiente)}</b></div>}
              </div>
            </div>
            <div className="col-md-6">
              <div className="row g-2 h-100">
                {[{ label: "Te entró", val: ingPeriodo, color: PASTEL.menta, txt: "#2f9e6e" }, { label: "Gastaste", val: gastoPeriodo, color: PASTEL.rosa, txt: "#d6448a" }, { label: "Libre", val: libre, color: PASTEL.mantequilla, txt: "#b58900" }].map(k => (
                  <div className="col-4" key={k.label}>
                    <div className="card card-bonita h-100 text-center p-2" style={{ background: k.color + "33" }}>
                      <div className="fw-bold" style={{ color: k.txt }}>{fmt(k.val)}</div>
                      <div className="text-muted small text-uppercase">{k.label}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <PeriodoBtns />

          {proximosVencer.length > 0 && (
            <div className="alert d-flex align-items-center gap-2 small rounded-4" style={{ background: PASTEL.durazno + "44", border: "1px solid " + PASTEL.durazno }}>
              <i className="bi bi-bell-fill" style={{ color: "#c97c3a" }} /> Compromisos por vencer: {proximosVencer.map(c => `${c.nombre} (día ${c.dia})`).join(" · ")}
            </div>
          )}

          <div className="card card-bonita p-3 mb-3">
            <div className="titulo-seccion small mb-2"><i className="bi bi-wallet2 me-1" />Carteras</div>
            {nombresCarteras.length === 0 && <div className="text-muted small">Aún no tienes carteras. Ve a la pestaña "Carteras" para crear la primera.</div>}
            <div className="d-flex flex-wrap gap-2">
              {nombresCarteras.map((c, i) => (
                <div key={c} className="rounded-4 p-2" style={{ minWidth: 130, background: PASTEL_LISTA[i % PASTEL_LISTA.length] + "2e" }}>
                  <div className="text-muted small">{c}</div>
                  <div className={`fw-bold ${saldos[c] >= 0 ? "" : "text-danger"}`}>{fmt(saldos[c])}</div>
                </div>
              ))}
            </div>
          </div>
        </>)}

        {seccion === "graficas" && (<>
          <div className="card card-bonita p-3 mb-3">
            <div className="titulo-seccion small mb-3"><i className="bi bi-pie-chart-fill me-1" />Cómo se reparte tu patrimonio</div>
            {nombresCarteras.length === 0 ? <div className="text-muted small">Crea una cartera primero.</div> : <DonutChart data={nombresCarteras.map(c => ({ label: c, value: saldos[c] }))} />}
          </div>
          <PeriodoBtns />
          {topGastos.length > 0 && (
            <div className="card card-bonita p-3 mb-3">
              <div className="titulo-seccion small mb-3"><i className="bi bi-bar-chart-line-fill me-1" />En qué se te va la plata</div>
              <BarrasCategoria data={topGastos.map(([cat, val]) => ({ label: cat, value: val }))} />
            </div>
          )}
          <div className="card card-bonita p-3 mb-3">
            <div className="titulo-seccion small mb-1"><i className="bi bi-graph-up me-1" />Evolución (últimos 6 meses)</div>
            <div className="text-muted small mb-2">Ingresos vs gastos mes a mes.</div>
            <BarrasMeses data={mesesEvolucion} />
          </div>
          <div className="card card-bonita p-3 mb-3">
            <div className="titulo-seccion small mb-1"><i className="bi bi-graph-up-arrow me-1" />Evolución de tu patrimonio</div>
            <div className="text-muted small mb-2">Cómo ha subido (o bajado) el total en tus cuentas mes a mes.</div>
            <LineaEvolucion data={evolucionPatrimonio} />
          </div>
        </>)}

        {seccion === "carteras" && (<>
          <div className="card card-bonita p-3 mb-3">
            <div className="titulo-seccion small mb-3"><i className="bi bi-wallet2 me-1" />Tus carteras</div>
            <div className="d-flex flex-wrap gap-2 mb-3">
              {nombresCarteras.map((c, i) => (
                <div key={c} className="rounded-4 p-2 d-flex flex-column gap-1" style={{ minWidth: 140, background: PASTEL_LISTA[i % PASTEL_LISTA.length] + "2e" }}>
                  <div className="d-flex justify-content-between align-items-center">
                    <span className="text-muted small">{c}</span>
                    <button className="btn btn-sm btn-link text-muted p-0" title="Quitar de la lista" onClick={() => quitarCartera(c)}><i className="bi bi-x-lg" /></button>
                  </div>
                  <div className={`fw-bold ${saldos[c] >= 0 ? "" : "text-danger"}`}>{fmt(saldos[c])}</div>
                </div>
              ))}
            </div>
            <div className="input-group">
              <input className="form-control" value={nuevaCartera} onChange={e => setNuevaCartera(e.target.value)} onKeyDown={e => e.key === "Enter" && agregarCartera()} placeholder="Ej: Efectivo, Nequi, Bancolombia..." />
              <button className="btn btn-bonito-primary" onClick={agregarCartera}><i className="bi bi-plus-lg me-1" />Crear cartera</button>
            </div>
          </div>

          <div className="card card-bonita p-3">
            <div className="titulo-seccion small mb-2"><i className="bi bi-magic me-1" />¿Alcanza en una cartera?</div>
            <div className="row g-2">
              <div className="col"><select className="form-select" value={simCartera} onChange={e => setSimCartera(e.target.value)}><option value="">Elige cartera...</option>{nombresCarteras.map(c => <option key={c} value={c}>{c}</option>)}</select></div>
              <div className="col"><input type="number" className="form-control" value={simMonto} onChange={e => setSimMonto(e.target.value)} placeholder="Precio a pagar" /></div>
            </div>
            {simN > 0 && simCartera && (
              <div className={`alert mt-3 mb-0 small rounded-4 ${simAlcanza ? "alert-success" : "alert-danger"}`}>
                {simAlcanza ? `Sí alcanza. Quedarían ${fmt(saldoSim - simN)} en "${simCartera}". 🎉` : `En "${simCartera}" hay ${fmt(saldoSim)} — faltan ${fmt(simN - saldoSim)}.`}
              </div>
            )}
          </div>
        </>)}

        {seccion === "movimientos" && (<>
          <div className="card card-bonita p-3 mb-3">
            <div className="titulo-seccion small mb-3"><i className="bi bi-plus-circle-fill me-1" />Nuevo movimiento</div>
            <div className="btn-group w-100 mb-3">
              <button className={`btn ${tipo === "ingreso" ? "btn-bonito-primary" : "btn-bonito-outline"}`} onClick={() => cambiarTipo("ingreso")}>+ Ingreso</button>
              <button className={`btn ${tipo === "gasto" ? "btn-bonito-primary" : "btn-bonito-outline"}`} onClick={() => cambiarTipo("gasto")}>- Gasto</button>
            </div>
            {nombresCarteras.length === 0 ? (
              <div className="alert alert-warning small rounded-4">Primero crea una cartera en la pestaña "Carteras".</div>
            ) : (
              <div className="row g-2 mb-2">
                <div className="col-md-6">
                  <label className="form-label small text-muted">{tipo === "ingreso" ? "¿A qué cartera entra?" : "¿De qué cartera sale?"}</label>
                  <select className="form-select" value={cartera} onChange={e => setCartera(e.target.value)}><option value="">Elige...</option>{nombresCarteras.map(c => <option key={c} value={c}>{c}</option>)}</select>
                </div>
                <div className="col-md-6">
                  <label className="form-label small text-muted">Categoría</label>
                  <select className="form-select" value={categoria} onChange={e => setCategoria(e.target.value)}>{(tipo === "ingreso" ? categorias.ingreso : categorias.egreso).map(c => <option key={c}>{c}</option>)}</select>
                </div>
                <div className="col-md-6"><label className="form-label small text-muted">Valor</label><input type="number" className="form-control" value={monto} onChange={e => setMonto(e.target.value)} placeholder="0" /></div>
                <div className="col-md-6"><label className="form-label small text-muted">Nota (opcional)</label><input className="form-control" value={nota} onChange={e => setNota(e.target.value)} placeholder="Ej: Mercado semana..." /></div>
                <div className="col-12">
                  <div className="rounded-4 p-2" style={{ background: "#faf3ff" }}>
                    <div className="small text-muted text-uppercase mb-1 fw-bold">¿No está tu categoría? Agrégala</div>
                    <div className="d-flex flex-wrap gap-1 mb-2">
                      {(tipo === "ingreso" ? categorias.ingreso : categorias.egreso).map(c => (
                        <span key={c} className="badge rounded-pill badge-bonito d-flex align-items-center gap-1">{c}<i className="bi bi-x-lg" style={{ cursor: "pointer", fontSize: 10 }} onClick={() => quitarCategoria(c)} /></span>
                      ))}
                    </div>
                    <div className="input-group input-group-sm">
                      <input className="form-control" value={nuevaCategoria} onChange={e => setNuevaCategoria(e.target.value)} onKeyDown={e => e.key === "Enter" && agregarCategoria()} placeholder="Nueva categoría..." />
                      <button className="btn btn-bonito-outline" onClick={agregarCategoria}><i className="bi bi-plus-lg" /></button>
                    </div>
                  </div>
                </div>
              </div>
            )}
            <button className="btn btn-bonito-primary" disabled={nombresCarteras.length === 0} onClick={agregarMov}><i className="bi bi-check-lg me-1" />Guardar</button>
          </div>

          <PeriodoBtns />

          <div className="card card-bonita p-3">
            <div className="titulo-seccion small mb-2"><i className="bi bi-list-ul me-1" />Movimientos ({vistas.length})</div>
            {vistas.length === 0 && <div className="text-muted small text-center py-3">Sin movimientos en este período.</div>}
            <div className="table-responsive" style={{ maxHeight: 400, overflowY: "auto" }}>
              <table className="table table-sm align-middle">
                <tbody>
                  {vistas.map(m => (
                    <tr key={m.id}>
                      <td><i className={`bi ${m.tipo === "ingreso" ? "bi-arrow-up-circle-fill text-success" : "bi-arrow-down-circle-fill text-danger"}`} /></td>
                      <td>{m.categoria} · <b>{m.cartera}</b>{m.nota ? ` · ${m.nota}` : ""}</td>
                      <td className={`fw-bold text-end ${m.tipo === "ingreso" ? "text-success" : "text-danger"}`}>{m.tipo === "gasto" ? "-" : ""}{fmt(m.monto)}</td>
                      <td className="text-muted small">{m.fechaISO}</td>
                      <td><button className="btn btn-sm btn-outline-danger rounded-circle" onClick={() => onEliminarMov(m.id)}><i className="bi bi-trash" /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>)}

        {seccion === "compromisos" && (
          <div className="card card-bonita p-3">
            <div className="titulo-seccion small mb-3"><i className="bi bi-arrow-repeat me-1" />Compromisos mensuales</div>
            {compromisosMensuales.length === 0 && <div className="text-muted small mb-2">Sin compromisos registrados.</div>}
            {compromisosMensuales.map(c => {
              const pagadoEsteMes = c.pagado && c.pagadoMes === mesActual;
              const dias = (() => { const d = c.dia - hoyNum; return d < 0 ? d + 30 : d; })();
              return (
                <div key={c.id} className="d-flex align-items-center gap-2 p-2 rounded-4 mb-2" style={{ background: pagadoEsteMes ? PASTEL.menta + "33" : dias <= 2 ? PASTEL.rosa + "33" : "#f8f5fc" }}>
                  <div className="flex-grow-1">
                    <div className={`fw-bold ${pagadoEsteMes ? "text-decoration-line-through" : ""}`}>{c.nombre}</div>
                    <div className="small text-muted">Día {c.dia}{c.cartera ? ` · ${c.cartera}` : ""}{c.nota ? ` · ${c.nota}` : ""}</div>
                  </div>
                  <div className={`fw-bold ${pagadoEsteMes ? "text-success" : "text-danger"}`}>{fmt(c.valor)}</div>
                  <button className={`btn btn-sm rounded-circle ${pagadoEsteMes ? "btn-success" : "btn-bonito-outline"}`} onClick={() => marcarPagado(c)}><i className="bi bi-check-lg" /></button>
                  <button className="btn btn-sm btn-outline-danger rounded-circle" onClick={() => onEliminarCompromiso(c.id)}><i className="bi bi-trash" /></button>
                </div>
              );
            })}
            <div className="row g-2 mt-2">
              <div className="col-md-6"><input className="form-control" value={cNombre} onChange={e => setCNombre(e.target.value)} placeholder="Nombre (ej: Arriendo)" /></div>
              <div className="col-md-6"><input type="number" className="form-control" value={cDia} onChange={e => setCDia(parseInt(e.target.value) || 1)} placeholder="Día del mes" min="1" max="31" /></div>
              <div className="col-md-6"><input type="number" className="form-control" value={cValor} onChange={e => setCValor(e.target.value)} placeholder="Valor" /></div>
              <div className="col-md-6"><input className="form-control" value={cCartera} onChange={e => setCCartera(e.target.value)} placeholder="Cartera de pago (opcional)" /></div>
            </div>
            <button className="btn btn-bonito-outline mt-2" onClick={agregarCompromisoMensual}><i className="bi bi-plus-lg me-1" />Agregar compromiso</button>
          </div>
        )}

        {seccion === "deudas" && (
          <div className="card card-bonita p-3">
            <div className="titulo-seccion small mb-3"><i className="bi bi-exclamation-circle me-1" />Deudas a plazo</div>
            {deudas.length === 0 && <div className="text-muted small mb-2">Sin deudas registradas.</div>}
            {deudas.map(d => {
              const liquidada = (d.saldoPendiente || 0) <= 0;
              return (
                <div key={d.id} className="p-2 rounded-4 mb-2" style={{ background: liquidada ? PASTEL.menta + "33" : "#f8f5fc" }}>
                  <div className="d-flex justify-content-between align-items-center flex-wrap gap-2">
                    <div>
                      <div className="fw-bold">{d.nombre} {liquidada && <span className="badge rounded-pill text-bg-success">Pagada</span>}</div>
                      <div className="small text-muted">Cuota {fmt(d.valor)} · Total {fmt(d.valorTotal)}{d.nota ? ` · ${d.nota}` : ""}</div>
                    </div>
                    <div className="text-end">
                      <div className={`fw-bold ${liquidada ? "text-success" : "text-danger"}`}>{fmt(d.saldoPendiente)}</div>
                      <div className="small text-muted">pendiente</div>
                    </div>
                  </div>
                  <div className="mt-2 d-flex gap-2">
                    {!liquidada && <button className="btn btn-sm btn-bonito-outline" onClick={() => pagarCuota(d)}>Pagar cuota ({fmt(d.valor)})</button>}
                    <button className="btn btn-sm btn-outline-danger rounded-circle" onClick={() => onEliminarCompromiso(d.id)}><i className="bi bi-trash" /></button>
                  </div>
                </div>
              );
            })}
            <div className="row g-2 mt-2">
              <div className="col-12"><input className="form-control" value={dNombre} onChange={e => setDNombre(e.target.value)} placeholder="Nombre de la deuda" /></div>
              <div className="col-md-6"><input type="number" className="form-control" value={dValorTotal} onChange={e => setDValorTotal(e.target.value)} placeholder="Valor total" /></div>
              <div className="col-md-6"><input type="number" className="form-control" value={dCuota} onChange={e => setDCuota(e.target.value)} placeholder="Valor de cada cuota" /></div>
              <div className="col-12"><input className="form-control" value={dNota} onChange={e => setDNota(e.target.value)} placeholder="Nota (opcional)" /></div>
            </div>
            <button className="btn btn-bonito-outline mt-2" onClick={agregarDeuda}><i className="bi bi-plus-lg me-1" />Agregar deuda</button>
          </div>
        )}

        {seccion === "ajustes" && (
          <div className="card card-bonita p-3" style={{ maxWidth: 420 }}>
            <div className="titulo-seccion small mb-3"><i className="bi bi-gear me-1" />Cambiar mi clave</div>
            {msgClave && <div className={`alert small rounded-4 ${msgClave.tipo === "ok" ? "alert-success" : "alert-danger"}`}>{msgClave.texto}</div>}
            <label className="form-label small text-muted">Clave actual</label>
            <input type="password" className="form-control mb-2" value={claveActual} onChange={e => setClaveActual(e.target.value)} />
            <label className="form-label small text-muted">Clave nueva</label>
            <input type="password" className="form-control mb-3" value={claveNueva} onChange={e => setClaveNueva(e.target.value)} />
            <button className="btn btn-bonito-primary" onClick={guardarClaveNueva}>Guardar</button>
          </div>
        )}

      </div>
    </div>
  );
}
