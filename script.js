let asignaturas = [];
let estados = {};

// Cargar datos desde data.json
fetch('data.json')
  .then(res => {
    if (!res.ok) {
      throw new Error(`No se pudo cargar data.json (${res.status})`);
    }
    return res.json();
  })
  .then(data => {
    asignaturas = data.asignaturas;
    cargarEstadosGuardados();
    renderMalla();
  })
  .catch(error => {
    console.error(error);
    const container = document.getElementById("malla-container");
    if (container) {
      container.innerHTML =
        '<p id="mensaje-error">No se pudo cargar la malla curricular.</p>';
    }
  });

function cargarEstadosGuardados() {
  try {
    const guardado = localStorage.getItem("estadoMalla");
    estados = guardado ? JSON.parse(guardado) : {};
  } catch (error) {
    console.warn("No se pudo leer el progreso guardado.", error);
    estados = {};
  }

  if (!estados || typeof estados !== "object" || Array.isArray(estados)) {
    estados = {};
  }

  if (Object.keys(estados).length === 0) {
    asignaturas.forEach(a => {
      estados[a.id] = { completado: false, nota: "" };
    });
  }

  // Agrega estado a ramos nuevos sin borrar el progreso existente.
  asignaturas.forEach(a => {
    if (!estados[a.id]) {
      estados[a.id] = { completado: false, nota: "" };
    }
  });
}

function guardarEstado() {
  localStorage.setItem("estadoMalla", JSON.stringify(estados));
  actualizarAvance();
}

function renderMalla() {
  const container = document.getElementById("malla-container");
  container.innerHTML = "";

  const semestres = {};

  asignaturas.forEach(a => {
    if (!semestres[a.semestre]) {
      semestres[a.semestre] = [];
    }

    semestres[a.semestre].push(a);
  });

  // Los semestres 11 a 14 corresponden a los internados
  // y se muestran como una sola columna final.
  const asignaturasInternado = [];
  [11, 12, 13, 14].forEach(semestreInternado => {
    asignaturasInternado.push(...(semestres[semestreInternado] || []));
    delete semestres[semestreInternado];
  });

  if (asignaturasInternado.length > 0) {
    semestres[11] = asignaturasInternado;
  }

  const años = {};

  Object.keys(semestres).forEach(semStr => {
    const sem = parseInt(semStr, 10);

    // La UDA tiene 10 semestres lectivos y los internados
    // de los semestres 11 al 14 agrupados en el sexto año.
    let año;

    if (sem <= 10) {
      año = Math.ceil(sem / 2);
    } else {
      año = 6;
    }

    if (!años[año]) {
      años[año] = [];
    }

    años[año].push({
      semestre: sem,
      asignaturas: semestres[sem],
      nombre: sem === 11 ? "Semestres 11-14" : `Semestre ${sem}`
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

          const esMedInterna =
            a.nombre.toLowerCase().includes("semiología médico quirúrgica") ||
            a.nombre.toLowerCase().includes("integrado médico-quirúrgico");

          const esInternado =
            a.nombre.toLowerCase().includes("internado");

          if (esMedInterna) {
            claseAsignatura += " med-interna";
          }

          if (esInternado) {
            claseAsignatura += " internado";
          }

          div.className = claseAsignatura;
          div.id = `asignatura-${a.id}`;
          div.dataset.creditos = a.creditos || 0;

          div.innerHTML = `
            <h4>${a.nombre}</h4>
            <small>${a.area}</small>
            ${a.creditos ? `<small>${a.creditos} SCT</small>` : ''}
            ${completado && estados[a.id]?.nota
              ? `<p class="nota-mostrada">Nota: <strong>${estados[a.id].nota}</strong></p>`
              : ''}
            <div class="nota-section">
              <input
                class="nota"
                type="text"
                placeholder="Ingresa tu nota"
                value="${estados[a.id]?.nota || ''}"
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

            div.onclick = (e) => {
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
                guardarEstado();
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
              guardarEstado();
              renderMalla();
            };

            const botonNota = div.querySelector(".nota-button");

            botonNota.onclick = (ev) => {
              ev.stopPropagation();
              div.classList.toggle("mostrar-nota");
            };

            const inputNota = div.querySelector(".nota");

            inputNota.onclick = (ev) => {
              ev.stopPropagation();
            };

            inputNota.onchange = (ev) => {
              const valor = ev.target.value.trim().replace(",", ".");
              estados[a.id].nota = valor;
              guardarEstado();
            };

            inputNota.oninput = (ev) => {
              estados[a.id].nota = ev.target.value.trim().replace(",", ".");
              guardarEstado();
            };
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

  if (typeof asignatura.prerrequisito === 'number') {
    return !estados[asignatura.prerrequisito]?.completado;
  }

  return asignatura.prerrequisito.some(
    id => !estados[id]?.completado
  );
}

function actualizarAvance() {
  const total = asignaturas.length;
  const completados = asignaturas.filter(
    a => estados[a.id]?.completado
  ).length;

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

  const aprobadas = asignaturas.filter(
    a => estados[a.id]?.completado
  );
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

  const porcentaje = total
    ? Math.round((completados / total) * 100)
    : 0;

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
    .map(a =>
      parseFloat(String(estados[a.id]?.nota || "").replace(",", "."))
    )
    .filter(n => !isNaN(n) && n >= 1 && n <= 7);

  const promedio = notasValidas.length
    ? (
        notasValidas.reduce((sum, n) => sum + n, 0) /
        notasValidas.length
      ).toFixed(2)
    : "0.0";

  const promedioDiv = document.getElementById("promedio-general");

  if (promedioDiv) {
    promedioDiv.textContent = `Promedio general: ${promedio}`;
  }
}

function resetearMalla() {
  if (confirm("¿Estás segura que quieres resetear toda la malla?")) {
    asignaturas.forEach(a => {
      estados[a.id] = { completado: false, nota: "" };
    });

    localStorage.removeItem("estadoMalla");
    renderMalla();
  }
}
