let asignaturas = [];
let estados = {};
let usuarioActual = null;
let guardandoEnNube = false;

const STORAGE_KEY = "estadoMallaUDA";
const FIRESTORE_COLLECTION = "usuariosUDA";

// Cargar datos desde data.json
fetch("data.json")
  .then(res => {
    if (!res.ok) {
      throw new Error(`No se pudo cargar data.json (${res.status})`);
    }
    return res.json();
  })
  .then(data => {
    asignaturas = Array.isArray(data.asignaturas) ? data.asignaturas : [];
    cargarEstadosGuardados();
    renderMalla();
    inicializarFirebaseSiExiste();
  })
  .catch(error => {
    console.error(error);
    const container = document.getElementById("malla-container");
    if (container) {
      container.innerHTML =
        '<p id="mensaje-error">No se pudo cargar la malla curricular.</p>';
    }
  });

function normalizarMapaEstados(raw) {
  const limpio = {};
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    Object.keys(raw).forEach(id => {
      const item = raw[id] || {};
      limpio[id] = {
        completado: !!item.completado,
        nota: item.nota != null ? String(item.nota) : ""
      };
    });
  }

  asignaturas.forEach(a => {
    if (!limpio[a.id]) {
      limpio[a.id] = { completado: false, nota: "" };
    }
  });

  return limpio;
}

function cargarEstadosGuardados() {
  try {
    const guardado = localStorage.getItem(STORAGE_KEY);
    const parsed = guardado ? JSON.parse(guardado) : {};
    estados = normalizarMapaEstados(parsed);
  } catch (error) {
    console.warn("No se pudo leer el progreso guardado.", error);
    estados = normalizarMapaEstados({});
  }
}

function guardarEstadoLocal() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(estados));
}

async function guardarEstado(syncNube = true) {
  guardarEstadoLocal();
  actualizarAvance();

  if (!syncNube || !usuarioActual) return;

  const puente = window.MallaFirebase;
  if (!puente || typeof puente.guardarProgreso !== "function") return;

  try {
    guardandoEnNube = true;
    await puente.guardarProgreso(FIRESTORE_COLLECTION, usuarioActual.uid, {
      estados,
      actualizadoEn: Date.now()
    });
  } catch (error) {
    console.warn("No se pudo sincronizar con Firestore.", error);
  } finally {
    guardandoEnNube = false;
  }
}

function inicializarFirebaseSiExiste() {
  const puente = window.MallaFirebase;
  if (!puente || typeof puente.onAuthChange !== "function") return;

  puente.onAuthChange(async user => {
    usuarioActual = user || null;
    actualizarVisibilidadSesion();

    if (!usuarioActual) {
      return;
    }

    try {
      const docData = await puente.obtenerProgreso(
        FIRESTORE_COLLECTION,
        usuarioActual.uid
      );

      if (docData && docData.estados) {
        estados = normalizarMapaEstados(docData.estados);
        guardarEstadoLocal();
      } else {
        // Migra el progreso local previo si el usuario aún no tiene documento en Firestore.
        await puente.guardarProgreso(FIRESTORE_COLLECTION, usuarioActual.uid, {
          estados,
          actualizadoEn: Date.now()
        });
      }

      renderMalla();
    } catch (error) {
      console.warn("Error al cargar progreso desde Firestore.", error);
    }
  });
}

function actualizarVisibilidadSesion() {
  const gate = document.getElementById("auth-gate");
  const app = document.getElementById("app-content");
  const correoSpan = document.getElementById("usuario-correo");

  if (correoSpan) {
    correoSpan.textContent = usuarioActual ? usuarioActual.email || "" : "";
  }

  if (gate && app) {
    const exigirLogin = gate.dataset.exigirLogin === "true";
    if (exigirLogin) {
      gate.style.display = usuarioActual ? "none" : "flex";
      app.style.display = usuarioActual ? "block" : "none";
    } else {
      gate.style.display = "none";
      app.style.display = "block";
    }
  }
}

function renderMalla() {
  const container = document.getElementById("malla-container");
  if (!container) return;
  container.innerHTML = "";

  const semestres = {};

  asignaturas.forEach(a => {
    if (!semestres[a.semestre]) {
      semestres[a.semestre] = [];
    }

    semestres[a.semestre].push(a);
  });

  const años = {};

  Object.keys(semestres).forEach(semStr => {
    const sem = parseInt(semStr, 10);
    const año = Math.ceil(sem / 2);

    if (!años[año]) {
      años[año] = [];
    }

    años[año].push({
      semestre: sem,
      asignaturas: semestres[sem],
      nombre: `Semestre ${sem}`
    });
  });

  const añosOrdenados = Object.keys(años)
    .map(n => parseInt(n, 10))
    .sort((a, b) => a - b);

  const divAñosContenedor = document.createElement("div");
  divAñosContenedor.style.display = "flex";
  divAñosContenedor.style.gap = "2mm";
  divAñosContenedor.style.overflowX = "auto";

  añosOrdenados.forEach(año => {
    const divAño = document.createElement("div");
    divAño.className = `año año${año}`;

    const h2 = document.createElement("h2");
    h2.textContent = `AÑO ${año}`;
    divAño.appendChild(h2);

    const gridAño = document.createElement("div");
    gridAño.className = "grid-año";
    gridAño.style.gap = "1mm";

    años[año]
      .sort((a, b) => a.semestre - b.semestre)
      .forEach(grupo => {
        const divSemestre = document.createElement("div");
        divSemestre.className = "semestre";
        divSemestre.innerHTML = `<h3>${grupo.nombre}</h3>`;

        const grid = document.createElement("div");
        grid.className = "grid-asignaturas";

        grupo.asignaturas.forEach(a => {
          const bloqueado = tienePrerrequisitoNoCompletado(a);
          const completado = !!estados[a.id]?.completado;
          const div = document.createElement("div");

          let claseAsignatura = "asignatura";

          if (completado) {
            claseAsignatura += " completado";
          } else if (bloqueado) {
            claseAsignatura += " bloqueado";
          } else {
            claseAsignatura += " disponible";
          }

          const nombreLower = String(a.nombre || "").toLowerCase();
          const esMedInterna =
            nombreLower.includes("semiología médico quirúrgica") ||
            nombreLower.includes("integrado médico-quirúrgico") ||
            nombreLower.includes("medicina interna");

          const esInternado = nombreLower.includes("internado");

          if (esMedInterna) {
            claseAsignatura += " med-interna";
          }

          if (esInternado) {
            claseAsignatura += " internado";
          }

          div.className = claseAsignatura;
          div.id = `asignatura-${a.id}`;
          div.dataset.creditos = a.creditos || 0;

          const notaActual = estados[a.id]?.nota || "";

          div.innerHTML = `
            <h4>${a.nombre}</h4>
            <small>${a.area || ""}</small>
            ${a.creditos ? `<small>${a.creditos} SCT</small>` : ""}
            ${
              completado && notaActual
                ? `<p class="nota-mostrada"><strong>${notaActual}</strong></p>`
                : ""
            }
            <div class="nota-section">
              <input
                class="nota"
                type="text"
                placeholder="Ingresa tu nota"
                value="${String(notaActual).replace(/"/g, "&quot;")}"
              >
            </div>
            <div
              class="nota-button"
              title="Mostrar/Ocultar nota"
            ></div>
          `;

          if (!bloqueado) {
            div.style.position = "relative";
            div.style.cursor = "pointer";

            div.onclick = async e => {
              const rect = div.getBoundingClientRect();
              const clickX = e.clientX - rect.left;
              const clickY = e.clientY - rect.top;
              const esquinaAncho = rect.width * 0.25;
              const esquinaAlto = rect.height * 0.25;

              if (
                clickX > rect.width - esquinaAncho &&
                clickY > rect.height - esquinaAlto
              ) {
                div.classList.toggle("mostrar-nota");
                return;
              }

              // Permite desmarcar una asignatura aprobada.
              if (estados[a.id]?.completado) {
                estados[a.id].completado = false;
                await guardarEstado(true);
                renderMalla();
                return;
              }

              const nota = parseFloat(
                String(estados[a.id]?.nota || "").replace(",", ".")
              );

              if (!nota || isNaN(nota) || nota < 1 || nota > 7) {
                alert(
                  "Debes ingresar una nota válida entre 1.0 y 7.0 antes de marcar como completado."
                );
                return;
              }

              estados[a.id].completado = true;
              await guardarEstado(true);
              renderMalla();
            };

            const botonNota = div.querySelector(".nota-button");
            if (botonNota) {
              botonNota.onclick = ev => {
                ev.stopPropagation();
                div.classList.toggle("mostrar-nota");
              };
            }

            const inputNota = div.querySelector(".nota");
            if (inputNota) {
              inputNota.onclick = ev => {
                ev.stopPropagation();
              };

              const manejarNota = async ev => {
                const valor = ev.target.value.trim().replace(",", ".");
                estados[a.id].nota = valor;
                await guardarEstado(true);
              };

              inputNota.onchange = manejarNota;
              inputNota.oninput = manejarNota;
            }
          }

          if (bloqueado) {
            div.title =
              "Esta asignatura está bloqueada por prerrequisitos no cumplidos.";
          }

          grid.appendChild(div);
        });

        divSemestre.appendChild(grid);
        gridAño.appendChild(divSemestre);
      });

    divAño.appendChild(gridAño);
    divAñosContenedor.appendChild(divAño);
  });

  container.appendChild(divAñosContenedor);

  if (!document.getElementById("promedio-general")) {
    const promedioDiv = document.createElement("div");
    promedioDiv.id = "promedio-general";
    promedioDiv.textContent = "Promedio general: 0.0";
    container.appendChild(promedioDiv);
  }

  actualizarAvance();
}

function tienePrerrequisitoNoCompletado(asignatura) {
  if (!asignatura.prerrequisito) {
    return false;
  }

  if (
    typeof asignatura.prerrequisito === "number" ||
    typeof asignatura.prerrequisito === "string"
  ) {
    return !estados[asignatura.prerrequisito]?.completado;
  }

  return asignatura.prerrequisito.some(id => !estados[id]?.completado);
}

function actualizarAvance() {
  const total = asignaturas.length;
  const completados = asignaturas.filter(a => estados[a.id]?.completado).length;

  const contadorAprobadas = document.getElementById("ramos-aprobados");
  const contadorCursando = document.getElementById("ramos-cursando");
  const creditosAprobadosElemento =
    document.getElementById("creditos-aprobados");
  const creditosTotalesElemento =
    document.getElementById("creditos-totales");

  if (contadorAprobadas) {
    contadorAprobadas.textContent = completados;
  }

  if (contadorCursando) {
    contadorCursando.textContent = document.querySelectorAll(
      ".asignatura.cursando"
    ).length;
  }

  const aprobadas = asignaturas.filter(a => estados[a.id]?.completado);
  const creditosAprobados = aprobadas.reduce(
    (sum, a) => sum + (Number(a.creditos) || 0),
    0
  );
  const creditosTotales = asignaturas.reduce(
    (sum, a) => sum + (Number(a.creditos) || 0),
    0
  );

  if (creditosAprobadosElemento) {
    creditosAprobadosElemento.textContent = creditosAprobados;
  }

  if (creditosTotalesElemento) {
    creditosTotalesElemento.textContent = creditosTotales;
  }

  const porcentaje = total ? Math.round((completados / total) * 100) : 0;

  const progreso = document.querySelector(".progreso");
  const porcentajeTexto = document.getElementById("porcentaje");

  if (progreso) {
    progreso.style.width = `${porcentaje}%`;
    const barra = progreso.parentElement;
    if (barra) {
      barra.setAttribute("aria-valuenow", String(porcentaje));
    }
  }

  if (porcentajeTexto) {
    porcentajeTexto.innerText = `${porcentaje}%`;
  }

  const notasValidas = asignaturas
    .filter(a => estados[a.id]?.completado)
    .map(a => parseFloat(String(estados[a.id]?.nota || "").replace(",", ".")))
    .filter(n => !isNaN(n) && n >= 1 && n <= 7);

  const promedio = notasValidas.length
    ? (
        notasValidas.reduce((sum, n) => sum + n, 0) / notasValidas.length
      ).toFixed(2)
    : "0.0";

  const promedioDiv = document.getElementById("promedio-general");

  if (promedioDiv) {
    promedioDiv.textContent = `Promedio general: ${promedio}`;
  }
}

async function resetearMalla() {
  if (confirm("¿Estás segura que quieres resetear toda la malla?")) {
    asignaturas.forEach(a => {
      estados[a.id] = { completado: false, nota: "" };
    });

    localStorage.removeItem(STORAGE_KEY);
    await guardarEstado(true);
    renderMalla();
  }
}
