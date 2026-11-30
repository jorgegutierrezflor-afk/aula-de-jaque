(function () {
  "use strict";

  const find = (name) => document.getElementById("colegio-" + name);
  const courses = find("cursos");
  const reload = find("actualizar");
  const notice = find("estado");
  const format = new Intl.NumberFormat("es-ES");
  let pending = null;

  function add(parent, tag, text = "", className = "") {
    const node = document.createElement(tag);
    node.textContent = text;
    if (className) node.className = className;
    parent.append(node);
    return node;
  }

  function teacherDetails(parent, course) {
    const details = add(parent, "details", "", "colegio-detalles");
    add(details, "summary", "Ver clasificación");
    if (course.alumnos.length === 0) {
      add(details, "p", "Todavía no hay perfiles activos en este curso.", "colegio-sin-perfiles");
      return;
    }
    const surface = add(details, "div", "", "colegio-tabla");
    surface.tabIndex = 0;
    surface.setAttribute("role", "region");
    surface.setAttribute("aria-label", "Clasificación de " + course.nombre);
    const table = add(surface, "table");
    add(table, "caption", "Clasificación de " + course.nombre, "sr-only");
    const headings = add(add(table, "thead"), "tr");
    for (const title of ["Alias", "Puntos", "Partidas", "Nivel", "Nivel CPU"]) add(headings, "th", title).scope = "col";
    const body = add(table, "tbody");
    for (const profile of course.alumnos) {
      const row = add(body, "tr");
      add(row, "th", profile.alias).scope = "row";
      for (const value of [profile.puntos, profile.partidas, profile.nivel, profile.nivelCpu]) {
        add(row, "td", typeof value === "number" ? format.format(value) : value || "—");
      }
    }
  }

  function courseCard(parent, course, esDocente) {
    const listItem = add(parent, "li", "", "colegio-curso");
    add(listItem, "h2", course.nombre);
    const metrics = add(listItem, "dl", "", "colegio-datos");
    for (const [label, value] of [["Perfiles", course.perfiles], ["Partidas", course.partidas], ["Puntos", course.puntos]]) {
      const pair = add(metrics, "div");
      add(pair, "dt", label);
      add(pair, "dd", format.format(value));
    }
    if (esDocente && Array.isArray(course.alumnos)) teacherDetails(listItem, course);
  }

  async function load() {
    pending?.abort();
    const controller = new AbortController();
    pending = controller;
    const timeout = window.setTimeout(() => controller.abort(), 9_000);
    reload.disabled = true;
    notice.textContent = "Cargando los cursos…";
    notice.classList.remove("retry");
    find("acceso").hidden = true;
    courses.setAttribute("aria-busy", "true");

    try {
      const response = await fetch("/api/colegio", {
        cache: "no-store", credentials: "same-origin", headers: { Accept: "application/json" }, signal: controller.signal,
      });
      if (pending !== controller) return;
      if (response.status === 401 || response.status === 403) {
        courses.replaceChildren();
        courses.hidden = true;
        find("volver").hidden = true;
        find("acceso").hidden = false;
        window.location.replace("../?ir=otrasClases#perfil");
        return;
      }
      if (!response.ok) throw new Error("No hemos podido cargar los cursos. Vuelve a intentarlo.");
      const data = await response.json();
      if (pending !== controller) return;
      if (!Array.isArray(data.clases)) throw new Error("No hemos podido cargar los cursos. Vuelve a intentarlo.");
      const esDocente = data.esDocente === true;
      const fragment = document.createDocumentFragment();
      for (const course of data.clases) courseCard(fragment, course, esDocente);
      courses.toggleAttribute("data-docente", esDocente);
      courses.replaceChildren(fragment);
      courses.hidden = false;
      const back = find("volver");
      back.href = esDocente ? "../#gestion-docente" : "../clase/";
      back.textContent = esDocente ? "Panel docente" : "Mi clase";
      back.hidden = false;
      notice.textContent = "";
      reload.textContent = "Actualizar";
      reload.hidden = false;
    } catch {
      if (pending !== controller) return;
      courses.replaceChildren();
      courses.hidden = true;
      find("volver").hidden = true;
      notice.textContent = "No hemos podido cargar los cursos. Vuelve a intentarlo.";
      notice.classList.add("retry");
      reload.textContent = "Volver a intentar";
      reload.hidden = false;
    } finally {
      window.clearTimeout(timeout);
      if (pending === controller) {
        pending = null;
        reload.disabled = false;
        courses.removeAttribute("aria-busy");
      }
    }
  }

  reload.addEventListener("click", load);
  window.addEventListener("pagehide", () => {
    pending?.abort();
    pending = null;
    courses.replaceChildren();
    courses.hidden = true;
  });
  window.addEventListener("pageshow", (event) => { if (event.persisted) load(); });
  load();
})();
