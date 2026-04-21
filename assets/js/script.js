const API_KEY = "2cb0abd9d7661f9c91739f73aa7fbd25";
const URL_BASE = "https://api.themoviedb.org/3";
const IMG_URL = "https://image.tmdb.org/t/p/w500";
const MAX_POPULARES_CARRUSEL = 20;
const MAX_SERIES_GRILLA = 30;
const SERIES_POR_SLIDE = 6;
const SERIES_MS_ENTRE_AVANCES = 3800;
const SERIES_SLIDES_POR_AVANCE = 1;
const MAX_RESULTADOS_BUSQUEDA = 24;
const MAX_PERSONAS_BUSQUEDA = 5;
const MAX_CANDIDATOS_PERSONAJE = 10;
const MAX_PERSONAS_REPARTO_MODAL = 10;
const MAX_PERSONAL_CLAVE_MODAL = 8;
const STORAGE_KEYS = {
    peliculas: "peliculasFavoritas",
    series: "seriesFavoritas"
};

const peliculasCache = new Map();
const seriesCache = new Map();
const seccionesDisponibles = ["inicio", "buscar", "favoritos"];
const generoNombreAId = new Map();

let indiceCarrusel = 0;
let intervaloCarrusel = null;
let intervaloSeries = null;
let indiceSeriesActual = 0;

/*
 * Este bloque es el "arranque" de la app.
 * Cuando el HTML ya termino de cargar, aca conectamos todo:
 * 1) cargamos contenido inicial,
 * 2) preparamos menu y favoritos,
 * 3) habilitamos Enter para buscar sin tocar el boton.
 */
document.addEventListener("DOMContentLoaded", () => {
    cargarPopulares();
    cargarSeriesMasVistas();
    cargarGenerosBuscador();
    mostrarFavoritos();
    iniciarMenu();
    iniciarEventosInterfaz();
    mostrarSeccion("inicio");

    const inputBusqueda = document.getElementById("busqueda");
    const selectCriterio = document.getElementById("criterio-busqueda");
    const inputBusquedaFavoritos = document.getElementById("busqueda-favoritos");
    const selectCriterioFavoritos = document.getElementById("criterio-favoritos");

    const manejarEnter = (e) => {
        if (e.key === "Enter") {
            buscar();
        }
    };

    inputBusqueda?.addEventListener("keydown", manejarEnter);
    selectCriterio?.addEventListener("change", actualizarCampoBusquedaSegunCriterio);
    inputBusquedaFavoritos?.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
            buscarFavoritos();
        }
    });
    selectCriterioFavoritos?.addEventListener("change", actualizarCampoBusquedaFavoritosSegunCriterio);
    actualizarCampoBusquedaSegunCriterio();
    actualizarCampoBusquedaFavoritosSegunCriterio();
    void enriquecerFavoritosPendientes();
});

/*
 * Toma los botones del menu superior y les pone listener on click pára cceder a cada sección
 * Cada boton tiene un data-target con el id de seccion a mostrar.
 */
function iniciarMenu() {
    const botones = document.querySelectorAll(".menu-btn");

    botones.forEach((boton) => {
        boton.addEventListener("click", () => {
            const destino = boton.dataset.target;
            mostrarSeccion(destino);
        });
    });
}

function obtenerListaStorage(clave) {
    const data = localStorage.getItem(clave);
    return data ? JSON.parse(data) : [];
}

function guardarListaStorage(clave, lista) {
    localStorage.setItem(clave, JSON.stringify(lista));
}

function obtenerFavoritosUnificados() {
    const favPeliculas = obtenerListaStorage(STORAGE_KEYS.peliculas).map((item) => ({
        ...item,
        media_type: "movie",
        title: item.title || "Sin titulo",
        fecha: item.release_date || item.fecha || "Sin fecha"
    }));

    const favSeries = obtenerListaStorage(STORAGE_KEYS.series).map((item) => ({
        ...item,
        media_type: "tv",
        title: item.name || item.title || "Sin titulo",
        fecha: item.first_air_date || item.fecha || "Sin fecha"
    }));

    return [...favPeliculas, ...favSeries];
}

function obtenerAnioDesdeFecha(fecha) {
    const texto = String(fecha || "").trim();
    const match = texto.match(/\d{4}/);
    return match ? Number(match[0]) : null;
}

function construirFavoritoDesdeDetalle(detalle, mediaType) {
    const esPelicula = mediaType === "movie";
    const titulo = esPelicula ? detalle.title : detalle.name;
    const fecha = esPelicula ? detalle.release_date : detalle.first_air_date;

    const listaCast = (detalle.credits?.cast || []).slice(0, 30).map((persona) => ({
        nombre: persona.name || "",
        personaje: persona.character || ""
    }));

    const listaCrew = (detalle.credits?.crew || []).slice(0, 30).map((persona) => ({
        nombre: persona.name || "",
        trabajo: persona.job || ""
    }));

    return {
        id: detalle.id,
        media_type: mediaType,
        title: esPelicula ? (titulo || "Sin titulo") : undefined,
        name: esPelicula ? undefined : (titulo || "Sin titulo"),
        release_date: esPelicula ? (fecha || "Sin fecha") : undefined,
        first_air_date: esPelicula ? undefined : (fecha || "Sin fecha"),
        poster_path: detalle.poster_path || null,
        backdrop_path: detalle.backdrop_path || null,
        overview: detalle.overview || "Sin sinopsis disponible",
        genre_ids: (detalle.genres || []).map((genero) => genero.id),
        generos: (detalle.genres || []).map((genero) => genero.name),
        reparto: listaCast,
        personalClave: listaCrew,
        vote_average: Number(detalle.vote_average) || 0,
        vote_count: Number(detalle.vote_count) || 0,
        imdb_id: detalle.external_ids?.imdb_id || null
    };
}

function escapeHtml(texto) {
    return String(texto || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/\"/g, "&quot;")
        .replace(/'/g, "&#39;");
}


function iniciarEventosInterfaz() {
    document.addEventListener("click", (event) => {
        // Aca seteamos los listeners para toda la interfaz, incluyendo imagenes con data-action.
        const accionable = event.target.closest("[data-action]");
        if (!accionable) {
            return;
        }

        const accion = accionable.dataset.action;
        if (accion === "buscar") {
            buscar();
            return;
        }

        if (accion === "buscar-favoritos") {
            buscarFavoritos();
            return;
        }

        if (accion === "limpiar-busqueda") {
            limpiarBusqueda();
            return;
        }

        if (accion === "limpiar-favoritos") {
            limpiarBusquedaFavoritos();
            return;
        }

        if (accion === "abrir-modal-detalle") {
            const idDetalle = Number(accionable.dataset.id);
            const mediaTypeDetalle = accionable.dataset.mediaType;
            if (Number.isFinite(idDetalle) && (mediaTypeDetalle === "movie" || mediaTypeDetalle === "tv")) {
                abrirModalDetalle(idDetalle, mediaTypeDetalle);
            }
            return;
        }

        const id = Number(accionable.dataset.id);
        if (!Number.isFinite(id)) {
            return;
        }

        if (accion === "toggle-favorito-pelicula") {
            void toggleFavoritoPorId(id, accionable);
            return;
        }
        if (accion === "toggle-favorito-serie") {
            void toggleFavoritoSeriePorId(id, accionable);
        }
    });
}

/*
 * Muestra una sola seccion y oculta las otras.
 * Ademas, prende/apaga la clase activo en el menu para que se vea
 * en que parte esta parado el usuario.
 */
function mostrarSeccion(id) {
    seccionesDisponibles.forEach((seccionId) => {
        const seccion = document.getElementById(seccionId);
        if (!seccion) {
            return;
        }

        seccion.classList.toggle("oculta", seccionId !== id);
    });

    const botones = document.querySelectorAll(".menu-btn");
    botones.forEach((boton) => {
        boton.classList.toggle("activo", boton.dataset.target === id);
    });
}

function normalizarTexto(texto) {
    return (texto || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .trim();
}

async function cargarGenerosBuscador() {
    const dataList = document.getElementById("lista-generos");
    if (!dataList) {
        return;
    }

    const urlGeneroPeliculas = `${URL_BASE}/genre/movie/list?api_key=${API_KEY}&language=es-ES`;
    const urlGeneroSeries = `${URL_BASE}/genre/tv/list?api_key=${API_KEY}&language=es-ES`;

    try {
        const [respuestaPeliculas, respuestaSeries] = await Promise.all([
            fetch(urlGeneroPeliculas),
            fetch(urlGeneroSeries)
        ]);

        const [datosPeliculas, datosSeries] = await Promise.all([
            respuestaPeliculas.json(),
            respuestaSeries.json()
        ]);

        const mapa = new Map();
        (datosPeliculas.genres || []).forEach((genero) => mapa.set(genero.id, genero.name));
        (datosSeries.genres || []).forEach((genero) => mapa.set(genero.id, genero.name));

        const listaGeneros = Array.from(mapa.entries()).sort((a, b) => a[1].localeCompare(b[1], "es"));
        dataList.innerHTML = "";
        generoNombreAId.clear();

        listaGeneros.forEach(([id, nombre]) => {
            const opcion = document.createElement("option");
            opcion.value = nombre;
            dataList.appendChild(opcion);
            generoNombreAId.set(normalizarTexto(nombre), id);
        });
    } catch (error) {
        console.error("Error al cargar géneros:", error);
    }
}

function actualizarCampoBusquedaSegunCriterio() {
    const selectCriterio = document.getElementById("criterio-busqueda");
    const inputBusqueda = document.getElementById("busqueda");
    if (!selectCriterio || !inputBusqueda) {
        return;
    }

    const criterio = selectCriterio.value;
    inputBusqueda.value = "";

    if (criterio === "anio") {
        inputBusqueda.type = "number";
        inputBusqueda.min = "1900";
        inputBusqueda.max = "2099";
        inputBusqueda.step = "1";
        inputBusqueda.placeholder = "Ej: 2024";
        inputBusqueda.removeAttribute("list");
        return;
    }

    inputBusqueda.type = "text";
    inputBusqueda.removeAttribute("min");
    inputBusqueda.removeAttribute("max");
    inputBusqueda.removeAttribute("step");

    if (criterio === "nombre") {
        inputBusqueda.placeholder = "Ingresá un nombre";
        inputBusqueda.removeAttribute("list");
        return;
    }

    if (criterio === "persona") {
        inputBusqueda.placeholder = "Ingresá actor o personaje";
        inputBusqueda.removeAttribute("list");
        return;
    }

    inputBusqueda.placeholder = "Ingresá un género";
    inputBusqueda.setAttribute("list", "lista-generos");
}

function actualizarCampoBusquedaFavoritosSegunCriterio() {
    const selectCriterio = document.getElementById("criterio-favoritos");
    const inputBusqueda = document.getElementById("busqueda-favoritos");
    if (!selectCriterio || !inputBusqueda) {
        return;
    }

    const criterio = selectCriterio.value;
    inputBusqueda.value = "";

    if (criterio === "anio") {
        inputBusqueda.type = "number";
        inputBusqueda.min = "1900";
        inputBusqueda.max = "2099";
        inputBusqueda.step = "1";
        inputBusqueda.placeholder = "Ej: 2024";
        inputBusqueda.removeAttribute("list");
        return;
    }

    inputBusqueda.type = "text";
    inputBusqueda.removeAttribute("min");
    inputBusqueda.removeAttribute("max");
    inputBusqueda.removeAttribute("step");

    if (criterio === "nombre") {
        inputBusqueda.placeholder = "Favorito por nombre";
        inputBusqueda.removeAttribute("list");
        return;
    }

    if (criterio === "persona") {
        inputBusqueda.placeholder = "Actor o personaje en favoritos";
        inputBusqueda.removeAttribute("list");
        return;
    }

    inputBusqueda.placeholder = "Género en favoritos";
    inputBusqueda.setAttribute("list", "lista-generos");
}

function filtrarResultadosPorTipo(items, tipo) {
    if (tipo === "movie" || tipo === "tv") {
        return items.filter((item) => item.media_type === tipo);
    }
    return items;
}

function etiquetaTipoSeleccionado(tipo) {
    if (tipo === "movie") {
        return "películas";
    }
    if (tipo === "tv") {
        return "series";
    }
    return "películas y series";
}

function actualizarInfoFavoritos(total, hayFiltro, tipo = "all") {
    const info = document.getElementById("favoritos-info");
    if (!info) {
        return;
    }

    const etiquetaTipo = etiquetaTipoSeleccionado(tipo);

    if (!hayFiltro) {
        info.textContent = `Favoritos guardados (${etiquetaTipo}): ${total}`;
        return;
    }

    if (total <= 0) {
        info.textContent = `No encontré coincidencias en tus favoritos de ${etiquetaTipo}.`;
        return;
    }

    info.textContent = `Coincidencias en favoritos (${etiquetaTipo}): ${total}`;
}
// si se buisca por reparto o genero, se cargan los datos faltantes de cada favorito para poder filtrar correctamente sin perder favoritos que no tenian esos datos cargados

async function enriquecerFavoritosPendientes() {
    try {
        const peliculas = obtenerListaStorage(STORAGE_KEYS.peliculas);
        const series = obtenerListaStorage(STORAGE_KEYS.series);

        let cambiosPeliculas = false;
        let cambiosSeries = false;

        const peliculasEnriquecidas = await Promise.all(peliculas.map(async (item) => {
            if ((item.generos && item.generos.length > 0) && (item.reparto && item.reparto.length > 0)) {
                return item;
            }
            const detalle = await obtenerDetalleExtenso(item.id, "movie");
            cambiosPeliculas = true;
            return { ...item, ...construirFavoritoDesdeDetalle(detalle, "movie") };
        }));

        const seriesEnriquecidas = await Promise.all(series.map(async (item) => {
            if ((item.generos && item.generos.length > 0) && (item.reparto && item.reparto.length > 0)) {
                return item;
            }
            const detalle = await obtenerDetalleExtenso(item.id, "tv");
            cambiosSeries = true;
            return { ...item, ...construirFavoritoDesdeDetalle(detalle, "tv") };
        }));

        if (cambiosPeliculas) {
            guardarListaStorage(STORAGE_KEYS.peliculas, peliculasEnriquecidas);
        }

        if (cambiosSeries) {
            guardarListaStorage(STORAGE_KEYS.series, seriesEnriquecidas);
        }
    } catch (error) {
        console.error("No se pudo completar el enriquecimiento de favoritos:", error);
    }
}

function filtrarFavoritosLocales(favoritos, criterio, texto) {
    const termino = normalizarTexto(texto);

    if (criterio === "nombre") {
        return favoritos.filter((item) => normalizarTexto(item.title || item.name).includes(termino));
    }

    if (criterio === "anio") {
        const anio = Number(texto);
        if (!Number.isInteger(anio)) {
            return [];
        }
        return favoritos.filter((item) => obtenerAnioDesdeFecha(item.fecha) === anio);
    }

    if (criterio === "genero") {
        return favoritos.filter((item) => {
            const generos = item.generos || [];
            return generos.some((genero) => normalizarTexto(genero).includes(termino));
        });
    }

    if (criterio === "persona") {
        return favoritos.filter((item) => {
            const reparto = item.reparto || [];
            const crew = item.personalClave || [];

            const matchReparto = reparto.some((persona) => {
                const nombre = normalizarTexto(persona.nombre || "");
                const personaje = normalizarTexto(persona.personaje || "");
                return nombre.includes(termino) || personaje.includes(termino);
            });

            if (matchReparto) {
                return true;
            }

            return crew.some((persona) => {
                const nombre = normalizarTexto(persona.nombre || "");
                const trabajo = normalizarTexto(persona.trabajo || "");
                return nombre.includes(termino) || trabajo.includes(termino);
            });
        });
    }

    return favoritos;
}

async function buscarFavoritos() {
    const texto = document.getElementById("busqueda-favoritos")?.value.trim() || "";
    const criterio = document.getElementById("criterio-favoritos")?.value || "nombre";
    const tipo = document.getElementById("tipo-favoritos")?.value || "all";

    let favoritos = filtrarResultadosPorTipo(obtenerFavoritosUnificados(), tipo);

    if (!texto) {
        mostrarResultados(favoritos, "favoritos-lista");
        actualizarInfoFavoritos(favoritos.length, tipo !== "all", tipo);
        return;
    }

    if (criterio === "persona" || criterio === "genero") {
        await enriquecerFavoritosPendientes();
        favoritos = filtrarResultadosPorTipo(obtenerFavoritosUnificados(), tipo);
    }

    const filtrados = filtrarFavoritosLocales(favoritos, criterio, texto);
    mostrarResultados(filtrados, "favoritos-lista");
    actualizarInfoFavoritos(filtrados.length, true, tipo);
}

function limpiarBusquedaFavoritos() {
    const inputBusqueda = document.getElementById("busqueda-favoritos");
    const selectCriterio = document.getElementById("criterio-favoritos");
    const selectTipo = document.getElementById("tipo-favoritos");

    if (inputBusqueda) {
        inputBusqueda.value = "";
    }

    if (selectCriterio) {
        selectCriterio.value = "nombre";
    }

    if (selectTipo) {
        selectTipo.value = "all";
    }

    actualizarCampoBusquedaFavoritosSegunCriterio();
    mostrarFavoritos();
}

function construirUrl(path, params = {}) {
    const url = new URL(`${URL_BASE}${path}`);
    url.searchParams.set("api_key", API_KEY);

    Object.entries(params).forEach(([clave, valor]) => {
        if (valor !== undefined && valor !== null && valor !== "") {
            url.searchParams.set(clave, valor);
        }
    });

    return url.toString();
}

function normalizarResultado(item) {
    if (!item || (item.media_type !== "movie" && item.media_type !== "tv")) {
        return null;
    }

    return {
        id: item.id,
        media_type: item.media_type,
        title: item.media_type === "movie" ? item.title || "Sin titulo" : item.name || "Sin titulo",
        fecha: item.media_type === "movie" ? item.release_date || "Sin fecha" : item.first_air_date || "Sin fecha",
        poster_path: item.poster_path || null,
        genre_ids: item.genre_ids || [],
        popularity: Number(item.popularity) || 0,
        __matchTitulo: false,
        __matchCreditos: false
    };
}

function deduplicarResultados(resultados) {
    const mapa = new Map();

    resultados.forEach((item) => {
        if (!item) {
            return;
        }
        const clave = `${item.media_type}-${item.id}`;
        const existente = mapa.get(clave);

        if (!existente || item.popularity > existente.popularity) {
            mapa.set(clave, item);
        }
    });

    return Array.from(mapa.values());
}

function resolverGeneroId(terminoGenero) {
    const clave = normalizarTexto(terminoGenero);
    if (!clave) {
        return null;
    }

    if (generoNombreAId.has(clave)) {
        return generoNombreAId.get(clave);
    }

    for (const [nombreNormalizado, id] of generoNombreAId.entries()) {
        if (nombreNormalizado.includes(clave)) {
            return id;
        }
    }

    return null;
}

function normalizarListaConTipo(items, mediaType) {
    return (items || [])
        .map((item) => normalizarResultado({ ...item, media_type: mediaType }))
        .filter(Boolean);
}

async function obtenerCreditosDePersona(personaId) {
    // Si no hay traducciones al español, hacemos fallback sin language para no perder créditos.
    const respuestaEs = await fetch(construirUrl(`/person/${personaId}/combined_credits`, {
        language: "es-ES"
    }));
    const datosEs = await respuestaEs.json();

    if (Array.isArray(datosEs.cast) && datosEs.cast.length > 0) {
        return datosEs.cast;
    }

    const respuestaGlobal = await fetch(construirUrl(`/person/${personaId}/combined_credits`));
    const datosGlobal = await respuestaGlobal.json();
    return datosGlobal.cast || [];
}

async function coincideTextoEnCreditos(item, texto) {
    try {
        const respuestaEs = await fetch(construirUrl(`/${item.media_type}/${item.id}/credits`, {
            language: "es-ES"
        }));
        const datosEs = await respuestaEs.json();
        const termino = normalizarTexto(texto);
        let cast = datosEs.cast || [];

        if (cast.length === 0) {
            const respuestaGlobal = await fetch(construirUrl(`/${item.media_type}/${item.id}/credits`));
            const datosGlobal = await respuestaGlobal.json();
            cast = datosGlobal.cast || [];
        }

        return cast.some((persona) => {
            const nombreActor = normalizarTexto(persona.name);
            const nombrePersonaje = normalizarTexto(persona.character);
            return nombreActor.includes(termino) || nombrePersonaje.includes(termino);
        });
    } catch (error) {
        console.error("Error al consultar créditos:", error);
        return false;
    }
}

async function buscarPorNombre(texto) {
    const [respuestaMovie, respuestaTv] = await Promise.all([
        fetch(construirUrl("/search/movie", { query: texto, language: "es-ES", include_adult: false })),
        fetch(construirUrl("/search/tv", { query: texto, language: "es-ES", include_adult: false }))
    ]);

    const [datosMovie, datosTv] = await Promise.all([respuestaMovie.json(), respuestaTv.json()]);
    return [
        ...normalizarListaConTipo(datosMovie.results, "movie"),
        ...normalizarListaConTipo(datosTv.results, "tv")
    ];
}

async function buscarPorPersona(texto) {
    const termino = normalizarTexto(texto);
    const respuestaPersonas = await fetch(construirUrl("/search/person", {
        query: texto,
        include_adult: false
    }));
    const datosPersonas = await respuestaPersonas.json();
    const personas = (datosPersonas.results || []).slice(0, MAX_PERSONAS_BUSQUEDA);

    const porActores = [];
    if (personas.length > 0) {
        const creditosPorPersona = await Promise.all(personas.map((persona) => obtenerCreditosDePersona(persona.id)));

        creditosPorPersona.forEach((creditos) => {
            (creditos || []).forEach((item) => {
                if (item.media_type !== "movie" && item.media_type !== "tv") {
                    return;
                }
                const normalizado = normalizarResultado(item);
                if (!normalizado) {
                    return;
                }
                normalizado.__matchCreditos = true;
                porActores.push(normalizado);
            });
        });
    }

    // Si el texto es un personaje, buscamos títulos cercanos y validamos en créditos.
    const [respuestaMovie, respuestaTv] = await Promise.all([
        fetch(construirUrl("/search/movie", { query: texto, language: "es-ES", include_adult: false })),
        fetch(construirUrl("/search/tv", { query: texto, language: "es-ES", include_adult: false }))
    ]);
    const [datosMovie, datosTv] = await Promise.all([respuestaMovie.json(), respuestaTv.json()]);

    const candidatos = [
        ...normalizarListaConTipo(datosMovie.results, "movie"),
        ...normalizarListaConTipo(datosTv.results, "tv")
    ].slice(0, MAX_CANDIDATOS_PERSONAJE);

    const validaciones = await Promise.all(candidatos.map((item) => coincideTextoEnCreditos(item, termino)));
    const porPersonaje = candidatos.filter((_, idx) => validaciones[idx]);

    return [...porActores, ...porPersonaje];
}

async function buscarPorGenero(terminoGenero) {
    const generoId = resolverGeneroId(terminoGenero);
    if (!generoId) {
        return null;
    }
//En buscar por genero se muestran de manera descendente

    const [respuestaMovie, respuestaTv] = await Promise.all([
        fetch(construirUrl("/discover/movie", {
            language: "es-ES",
            include_adult: false,
            sort_by: "popularity.desc",
            with_genres: generoId
        })),
        fetch(construirUrl("/discover/tv", {
            language: "es-ES",
            include_adult: false,
            sort_by: "popularity.desc",
            with_genres: generoId
        }))
    ]);

    const [datosMovie, datosTv] = await Promise.all([respuestaMovie.json(), respuestaTv.json()]);
    return [
        ...normalizarListaConTipo(datosMovie.results, "movie"),
        ...normalizarListaConTipo(datosTv.results, "tv")
    ];
}

async function buscarPorAnio(anio) {
    const [respuestaMovie, respuestaTv] = await Promise.all([
        fetch(construirUrl("/discover/movie", {
            language: "es-ES",
            include_adult: false,
            sort_by: "popularity.desc",
            primary_release_year: anio
        })),
        fetch(construirUrl("/discover/tv", {
            language: "es-ES",
            include_adult: false,
            sort_by: "popularity.desc",
            first_air_date_year: anio
        }))
    ]);

    const [datosMovie, datosTv] = await Promise.all([respuestaMovie.json(), respuestaTv.json()]);
    return [
        ...normalizarListaConTipo(datosMovie.results, "movie"),
        ...normalizarListaConTipo(datosTv.results, "tv")
    ];
}

function actualizarInfoResultados(total, tipo = "all") {
    const info = document.getElementById("resultados-info");
    if (!info) {
        return;
    }

    const etiquetaTipo = etiquetaTipoSeleccionado(tipo);

    if (total <= 0) {
        info.textContent = `No se encontraron coincidencias para ${etiquetaTipo} con esos filtros.`;
        return;
    }

    info.textContent = `Resultados encontrados: ${total} (${etiquetaTipo})`;
}

/*
 * Busca peliculas y series al mismo tiempo:
 * nombre, personaje/actor, genero y fecha de estreno.
 */
async function buscar() {
    const texto = document.getElementById("busqueda")?.value.trim() || "";
    const criterio = document.getElementById("criterio-busqueda")?.value || "nombre";
    const tipo = document.getElementById("tipo-busqueda")?.value || "all";

    mostrarSeccion("buscar");

    if (!texto) {
        alert("Ingresá un valor para buscar.");
        return;
    }

    try {
        let resultados = [];

        if (criterio === "nombre") {
            resultados = await buscarPorNombre(texto);
        } else if (criterio === "persona") {
            resultados = await buscarPorPersona(texto);
        } else if (criterio === "genero") {
            const porGenero = await buscarPorGenero(texto);
            if (porGenero === null) {
                alert("No encontré ese género. Probá con uno de la lista sugerida.");
                return;
            }
            resultados = porGenero;
        } else if (criterio === "anio") {
            const anio = Number(texto);
            if (!Number.isInteger(anio) || anio < 1900 || anio > 2099) {
                alert("Ingresá un año válido entre 1900 y 2099.");
                return;
            }
            resultados = await buscarPorAnio(anio);
        }

        resultados = deduplicarResultados(resultados);
        resultados = filtrarResultadosPorTipo(resultados, tipo);
        resultados.sort((a, b) => b.popularity - a.popularity);
        const topResultados = resultados.slice(0, MAX_RESULTADOS_BUSQUEDA);

        actualizarInfoResultados(topResultados.length, tipo);
        mostrarResultados(topResultados, "resultados");
    } catch (error) {
        console.error("Error:", error);
        alert("Error al conectar con la API");
    }
}

function limpiarBusqueda() {
    const inputBusqueda = document.getElementById("busqueda");
    const selectCriterio = document.getElementById("criterio-busqueda");
    const selectTipo = document.getElementById("tipo-busqueda");
    const info = document.getElementById("resultados-info");
    const contenedor = document.getElementById("resultados");

    if (inputBusqueda) {
        inputBusqueda.value = "";
    }
    if (selectCriterio) {
        selectCriterio.value = "nombre";
    }
    if (selectTipo) {
        selectTipo.value = "all";
    }
    if (info) {
        info.textContent = "";
    }
    if (contenedor) {
        contenedor.innerHTML = "";
    }

    actualizarCampoBusquedaSegunCriterio();
}

/*
 * Carga peliculas populares en varias paginas y las junta en un solo arreglo.
 * Tambien elimina duplicados por id para que no se repitan en el carrusel.
 */
async function cargarPopulares() {
    const url = `${URL_BASE}/movie/popular?api_key=${API_KEY}&language=es-ES&page=1`;

    try {
        const respuesta = await fetch(url);
        const datos = await respuesta.json();
        mostrarCintaPopulares(datos.results || []);
    } catch (error) {
        console.error("Error al cargar populares:", error);
    }
}

/*
 * Arma visualmente el carrusel principal.
 * Aca se crean los slides, se guardan datos en cache y se inicia
 * la logica de movimiento manual/automatico del carrusel.
 */
/* viene de la variavble peliculasUnicas dada por cargarPopulares() para evitar duplicados en el carrusel */
function mostrarCintaPopulares(peliculas) {
    // Busca el contenedro del carrusel donde se pintarán las tarjetas
    const contenedor = document.getElementById("populares");
    const cinta = document.getElementById("cintaPopulares");

    if (!contenedor || !cinta) {
        return;
    }

    contenedor.innerHTML = "";

    if (intervaloCarrusel) {
        clearInterval(intervaloCarrusel);
        intervaloCarrusel = null;
    }

    if (peliculas.length === 0) {
        contenedor.innerHTML = "<p class='sin-resultados m-3'>No hay peliculas disponibles</p>";
        return;
    }

    const topPeliculas = peliculas.slice(0, MAX_POPULARES_CARRUSEL);

    topPeliculas.forEach((peli) => {
        peliculasCache.set(peli.id, {
            id: peli.id,
            title: peli.title,
            release_date: peli.release_date || "Sin fecha",
            poster_path: peli.poster_path,
            overview: peli.overview || "Sin sinopsis disponible",
            genre_ids: peli.genre_ids || []
        });

        const poster = peli.poster_path
            ? "https://image.tmdb.org/t/p/w780" + peli.poster_path
            : "assets/img/sin-imagen.jpg";

        const slide = document.createElement("div");
        slide.className = "carousel-item";
        slide.innerHTML = `
            <article class="cinta-item">
                <img src="${poster}" alt="${peli.title}" data-action="abrir-modal-detalle" data-id="${peli.id}" data-media-type="movie">
                <div class="cinta-caption">
                    <h3>${peli.title}</h3>
                    <p class="cinta-estreno">Estreno: ${peli.release_date || "Sin fecha"}</p>
                    <div class="acciones">
                        <button type="button" class="btn-detalle" data-action="abrir-modal-detalle" data-id="${peli.id}" data-media-type="movie">Ver mas</button>
                        <button type="button" class="btn-favorito" data-action="toggle-favorito-pelicula" data-tipo="pelicula" data-id="${peli.id}">${existeFavorito(peli.id) ? "Quitar" : "Favorito"}</button>
                    </div>
                </div>
            </article>
        `;

        contenedor.appendChild(slide);
    });

    const instanciaBootstrap = window.bootstrap?.Carousel?.getInstance(cinta);
    if (instanciaBootstrap) {
        instanciaBootstrap.dispose();
    }

    inicializarCarruselTarjetas(cinta, topPeliculas.length);
}

/*
 * Prepara controles del carrusel principal:
 * - click en flechas,
 * - pausa con hover,
 * - autoplay cada 3.8 segundos.
 */
function inicializarCarruselTarjetas(cinta, totalSlides) {
    //botones de avanzar y retroceder del carrusel 
    const btnPrev = cinta.querySelector(".carousel-control-prev");
    const btnNext = cinta.querySelector(".carousel-control-next");

    indiceCarrusel = 0;
    actualizarCarruselTarjetas(totalSlides);

    if (btnPrev) {
        btnPrev.onclick = (event) => {
            event.preventDefault();
            moverCarrusel(-1, totalSlides);
        };
    }

    if (btnNext) {
        btnNext.onclick = (event) => {
            event.preventDefault();
            moverCarrusel(1, totalSlides);
        };
    }

    cinta.onmouseenter = () => {
        if (intervaloCarrusel) {
            clearInterval(intervaloCarrusel);
            intervaloCarrusel = null;
        }
    };
// Tiempo de carrusel principal cada 3.8 segundos
    cinta.onmouseleave = () => {
        if (!intervaloCarrusel) {
            intervaloCarrusel = setInterval(() => moverCarrusel(1, totalSlides), 3800);
        }
    };

    intervaloCarrusel = setInterval(() => moverCarrusel(1, totalSlides), 3800);
}

function moverCarrusel(direccion, totalSlides) {
    indiceCarrusel = (indiceCarrusel + direccion + totalSlides) % totalSlides;
    actualizarCarruselTarjetas(totalSlides);
}

/*
 * Este metodo decide que slide va al centro y cuales quedan a los costados.
 * Lo hace agregando clases CSS segun la distancia de cada tarjeta
 * contra la posicion actual del carrusel.
 */
function actualizarCarruselTarjetas(totalSlides) {
    const items = Array.from(document.querySelectorAll("#populares .carousel-item"));

    items.forEach((item, idx) => {
        item.classList.remove("is-active", "pos-m1", "pos-m2", "pos-m3", "pos-p1", "pos-p2", "pos-p3");

        let distancia = idx - indiceCarrusel;
        if (distancia > totalSlides / 2) {
            distancia -= totalSlides;
        }
        if (distancia < -totalSlides / 2) {
            distancia += totalSlides;
        }

        if (distancia === 0) {
            item.classList.add("is-active");
        }
        if (distancia === -1) {
            item.classList.add("pos-m1");
        }
        if (distancia === -2) {
            item.classList.add("pos-m2");
        }
        if (distancia === -3) {
            item.classList.add("pos-m3");
        }
        if (distancia === 1) {
            item.classList.add("pos-p1");
        }
        if (distancia === 2) {
            item.classList.add("pos-p2");
        }
        if (distancia === 3) {
            item.classList.add("pos-p3");
        }
    });
}

/*
 * Pinta tarjetas de pelicula/serie en el contenedor que le pases.
 */
function mostrarResultados(items, idContenedor = "resultados") {
    const contenedor = document.getElementById(idContenedor);
    if (!contenedor) {
        return;
    }

    contenedor.innerHTML = "";

    if (items.length === 0) {
        contenedor.innerHTML = "<p class='sin-resultados'>No hay resultados</p>";
        return;
    }

    items.forEach((item) => {
        const mediaType = item.media_type === "tv" ? "tv" : "movie";
        const titulo = mediaType === "movie" ? item.title || "Sin titulo" : item.title || item.name || "Sin titulo";
        const fecha = mediaType === "movie"
            ? item.release_date || item.fecha || "Sin fecha"
            : item.first_air_date || item.fecha || "Sin fecha";

        if (mediaType === "movie") {
            peliculasCache.set(item.id, {
                id: item.id,
                title: titulo,
                release_date: fecha,
                poster_path: item.poster_path || null,
                overview: item.overview || "Sin sinopsis disponible",
                genre_ids: item.genre_ids || [],
                generos: item.generos || []
            });
        } else {
            seriesCache.set(item.id, {
                id: item.id,
                name: titulo,
                first_air_date: fecha,
                poster_path: item.poster_path || null,
                overview: item.overview || "Sin sinopsis disponible",
                genre_ids: item.genre_ids || [],
                generos: item.generos || []
            });
        }

        const div = document.createElement("div");
        div.className = "card";

        const enFavoritos = mediaType === "movie" ? existeFavorito(item.id) : existeFavoritoSerie(item.id);
        const poster = item.poster_path
            ? IMG_URL + item.poster_path
            : "assets/img/sin-imagen.jpg";
        const etiquetaTipo = mediaType === "movie" ? "Película" : "Serie";
        const accionFavorito = mediaType === "movie" ? "toggle-favorito-pelicula" : "toggle-favorito-serie";
        const dataTipo = mediaType === "movie" ? "pelicula" : "serie";

        div.innerHTML = `
            <img src="${poster}" alt="${titulo}" data-action="abrir-modal-detalle" data-id="${item.id}" data-media-type="${mediaType}">
            <div class="card-body">
                <span class="badge-tipo badge-${dataTipo}">${etiquetaTipo}</span>
                <h5>${titulo}</h5>
                <p>${fecha}</p>
                <div class="acciones">
                    <button type="button" class="btn-detalle" data-action="abrir-modal-detalle" data-id="${item.id}" data-media-type="${mediaType}">Ver más</button>
                    <button type="button" class="btn-favorito" data-action="${accionFavorito}" data-tipo="${dataTipo}" data-id="${item.id}">${enFavoritos ? "Quitar" : "Favorito"}</button>
                </div>
            </div>
        `;

        contenedor.appendChild(div);
    });
}

function existeFavorito(id) {
    return obtenerListaStorage(STORAGE_KEYS.peliculas).some((item) => item.id === id);
}

function sincronizarBotonesFavoritoPeliculas() {
    const botones = document.querySelectorAll('.btn-favorito[data-tipo="pelicula"]');
    botones.forEach((boton) => {
        const id = Number(boton.dataset.id);
        if (Number.isFinite(id)) {
            boton.textContent = existeFavorito(id) ? "Quitar" : "Favorito";
        }
    });
}

function sincronizarBotonesFavoritoSeries() {
    const botones = document.querySelectorAll('.btn-favorito[data-tipo="serie"]');
    botones.forEach((boton) => {
        const id = Number(boton.dataset.id);
        if (Number.isFinite(id)) {
            boton.textContent = existeFavoritoSerie(id) ? "Quitar" : "Favorito";
        }
    });
}

/*
 * Agrega o quita una pelicula de favoritos.
 * Se apoya en cache y localStorage, y despues refresca pantalla
 * para que los botones muestren el texto correcto.
 */
async function toggleFavoritoPorId(id, boton) {
    const pelicula = peliculasCache.get(id);
    if (!pelicula) {
        return;
    }

    const favoritos = obtenerListaStorage(STORAGE_KEYS.peliculas);
    const index = favoritos.findIndex((item) => item.id === pelicula.id);

    if (index >= 0) {
        favoritos.splice(index, 1);
        if (boton) {
            boton.textContent = "Favorito";
        }
    } else {
        let favoritoCompleto = {
            ...pelicula,
            media_type: "movie",
            generos: pelicula.generos || [],
            reparto: pelicula.reparto || [],
            personalClave: pelicula.personalClave || []
        };

        try {
            const detalle = await obtenerDetalleExtenso(id, "movie");
            favoritoCompleto = { ...favoritoCompleto, ...construirFavoritoDesdeDetalle(detalle, "movie") };
        } catch (error) {
            console.error("No se pudo enriquecer favorito de película:", error);
        }

        favoritos.push(favoritoCompleto);
        if (boton) {
            boton.textContent = "Quitar";
        }
    }

    guardarListaStorage(STORAGE_KEYS.peliculas, favoritos);
    mostrarFavoritos();
    sincronizarBotonesFavoritoPeliculas();
}

function mostrarFavoritos() {
    const favoritosUnificados = obtenerFavoritosUnificados();
    mostrarResultados(favoritosUnificados, "favoritos-lista");
    actualizarInfoFavoritos(favoritosUnificados.length, false, "all");
}

async function obtenerDetalleExtenso(id, mediaType) {
    const detalleUrl = construirUrl(`/${mediaType}/${id}`, {
        language: "es-ES",
        append_to_response: "credits,videos,images,external_ids"
    });

    const respuesta = await fetch(detalleUrl);
    const detalle = await respuesta.json();

    if (!respuesta.ok) {
        throw new Error(detalle?.status_message || "No se pudo cargar el detalle");
    }

    return detalle;
}

function extraerPersonalClave(detalle, mediaType) {
    const crew = detalle.credits?.crew || [];
    const esPelicula = mediaType === "movie";
    const trabajosImportantes = esPelicula
        ? ["Director", "Writer", "Screenplay", "Story", "Producer", "Executive Producer"]
        : ["Director", "Writer", "Screenplay", "Producer", "Executive Producer", "Creator"];

    const personal = crew
        .filter((persona) => trabajosImportantes.includes(persona.job))
        .slice(0, MAX_PERSONAL_CLAVE_MODAL)
        .map((persona) => `${persona.name} (${persona.job})`);

    if (!esPelicula && Array.isArray(detalle.created_by)) {
        detalle.created_by.forEach((persona) => {
            const etiqueta = `${persona.name} (Creador/a)`;
            if (!personal.includes(etiqueta) && personal.length < MAX_PERSONAL_CLAVE_MODAL) {
                personal.push(etiqueta);
            }
        });
    }

    return personal;
}

function obtenerTrailerYoutube(detalle) {
    const videos = detalle.videos?.results || [];
    const trailersYoutube = videos.filter((video) => {
        const key = String(video?.key || "").trim();
        return video.site === "YouTube"
            && video.type === "Trailer"
            && key.length > 0;
    });

    if (trailersYoutube.length === 0) {
        return null;
    }

    const trailerEs = trailersYoutube.find((video) => video.iso_639_1 === "es" || video.iso_639_1 === "es-ES");
    return trailerEs || trailersYoutube.find((video) => video.official) || trailersYoutube[0];
}

function construirCabeceraModal(detalle, mediaType) {
    const titulo = mediaType === "movie" ? (detalle.title || "Sin titulo") : (detalle.name || "Sin titulo");
    const fecha = mediaType === "movie" ? (detalle.release_date || "Sin fecha") : (detalle.first_air_date || "Sin fecha");
    const anio = obtenerAnioDesdeFecha(fecha) || "Sin dato";
    const generos = (detalle.genres || []).map((genero) => genero.name).join(", ") || "Sin género";
    const puntajeTmdb = Number(detalle.vote_average || 0).toFixed(1);
    const votosTmdb = Number(detalle.vote_count || 0);

    return `
        <div class="modal-cabecera-detalle">
            <div class="modal-cabecera-titulo">${escapeHtml(titulo)}</div>
            <div class="modal-cabecera-fila">
                <span class="modal-cabecera-chip">Año: ${escapeHtml(anio)}</span>
                <span class="modal-cabecera-chip">Géneros: ${escapeHtml(generos)}</span>
                <span class="modal-cabecera-chip">Puntuación TMDB: ${escapeHtml(puntajeTmdb)} (${escapeHtml(votosTmdb)} votos)</span>
            </div>
        </div>
    `;
}

function renderDetalleModal(detalle, mediaType) {
    const titulo = mediaType === "movie" ? (detalle.title || "Sin titulo") : (detalle.name || "Sin titulo");
    const sinopsis = detalle.overview || "Sin sinopsis disponible";
    const poster = detalle.poster_path ? `${IMG_URL}${detalle.poster_path}` : "assets/img/sin-imagen.jpg";
    const imagenSinTrailer = "assets/img/sin video.png";
    const backdropPath = detalle.backdrop_path || detalle.images?.backdrops?.[0]?.file_path;
    const backdrop = backdropPath ? `https://image.tmdb.org/t/p/w780${backdropPath}` : null;
    const reparto = (detalle.credits?.cast || []).slice(0, MAX_PERSONAS_REPARTO_MODAL);
    const personalClave = extraerPersonalClave(detalle, mediaType);
    const trailer = obtenerTrailerYoutube(detalle);

    const repartoHtml = reparto.length > 0
        ? reparto.map((persona) => `<li><strong>${escapeHtml(persona.name || "Sin nombre")}</strong> como ${escapeHtml(persona.character || "Sin personaje")}</li>`).join("")
        : "<li>Sin reparto disponible</li>";

    const personalHtml = personalClave.length > 0
        ? personalClave.map((persona) => `<li>${escapeHtml(persona)}</li>`).join("")
        : "<li>Sin personal clave disponible</li>";

    const trailerKey = String(trailer?.key || "").trim();
    const trailerHtml = trailerKey
        ? `<div class="detalle-trailer"><iframe src="https://www.youtube.com/embed/${encodeURIComponent(trailerKey)}" title="Trailer de ${escapeHtml(titulo)}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div>`
        : `
            <div class="detalle-trailer detalle-trailer-placeholder">
                <img src="${imagenSinTrailer}" alt="No hay trailer disponible para ${escapeHtml(titulo)}" onerror="this.onerror=null;this.src='assets/img/sin_imagen.png';">
            </div>
        `;

    return `
        <div class="detalle-layout">
            <div class="detalle-col-izq">
                <img class="detalle-poster" src="${poster}" alt="Poster de ${escapeHtml(titulo)}">
                ${backdrop ? `<img class="detalle-backdrop" src="${backdrop}" alt="Imagen promocional de ${escapeHtml(titulo)}">` : ""}
            </div>
            <div class="detalle-col-der">
                <div class="detalle-seccion detalle-seccion-trailer">
                    ${trailerHtml}
                </div>

                <div class="detalle-seccion">
                    <h6>Información</h6>
                    <p>${escapeHtml(sinopsis)}</p>
                </div>
            </div>

            <div class="detalle-col-inferior">
                <div class="detalle-dos-columnas">
                    <div class="detalle-seccion">
                        <h6>Reparto</h6>
                        <ul>${repartoHtml}</ul>
                    </div>

                    <div class="detalle-seccion">
                        <h6>Guion y direccion</h6>
                        <ul>${personalHtml}</ul>
                    </div>
                </div>
            </div>
        </div>
    `;
}

async function abrirModalDetalle(id, mediaType) {
    const modalElement = document.getElementById("detalleModal");
    const modalTitle = document.getElementById("detalleModalLabel");
    const modalBody = document.getElementById("detalleModalBody");

    if (!modalElement || !modalBody || !modalTitle || !window.bootstrap?.Modal) {
        return;
    }

    modalTitle.textContent = "Cargando detalle";
    modalBody.innerHTML = "<p class='sin-resultados'>Cargando detalle...</p>";

    const instanciaModal = window.bootstrap.Modal.getOrCreateInstance(modalElement);
    instanciaModal.show();

    try {
        const detalle = await obtenerDetalleExtenso(id, mediaType);
        modalTitle.classList.add("modal-title");
        modalTitle.innerHTML = construirCabeceraModal(detalle, mediaType);
        modalBody.innerHTML = renderDetalleModal(detalle, mediaType);
    } catch (error) {
        console.error("Error al abrir modal de detalle:", error);
        modalTitle.textContent = "Detalle";
        modalBody.innerHTML = "<p class='sin-resultados'>No se pudo cargar el detalle en este momento.</p>";
    }
}

/*
 * Carga series populares y arma el carrusel de series por bloques.
 * Tambien configura autoplay con pausa en hover y controles
 * para no saturar la vista cuando solo hay un slide.
 */
async function cargarSeriesMasVistas() {
    const contenedor = document.getElementById("series-top");
    const carrusel = document.getElementById("seriesCarousel");

    if (!contenedor || !carrusel) {
        return;
    }

    const urlPagina1 = `${URL_BASE}/tv/popular?api_key=${API_KEY}&language=es-ES&page=1`;
    const urlPagina2 = `${URL_BASE}/tv/popular?api_key=${API_KEY}&language=es-ES&page=2`;

    try {
        const [respuestaPagina1, respuestaPagina2] = await Promise.all([
            fetch(urlPagina1),
            fetch(urlPagina2)
        ]);

        const [datosPagina1, datosPagina2] = await Promise.all([
            respuestaPagina1.json(),
            respuestaPagina2.json()
        ]);

        const series = [
            ...(datosPagina1.results || []),
            ...(datosPagina2.results || [])
        ].slice(0, MAX_SERIES_GRILLA);

        if (series.length === 0) {
            contenedor.innerHTML = "<p class='sin-resultados'>No hay series disponibles</p>";
            return;
        }

        contenedor.innerHTML = "";

        for (let i = 0; i < series.length; i += SERIES_POR_SLIDE) {
            const bloque = series.slice(i, i + SERIES_POR_SLIDE);
            const item = document.createElement("div");
            item.className = "carousel-item" + (i === 0 ? " active" : "");

            const grilla = document.createElement("div");
            grilla.className = "series-grid";

            for (let j = 0; j < SERIES_POR_SLIDE; j++) {
                const serie = bloque[j];

                if (serie) {
                    //Acá se llama a la función que crea la tarjetita, se llama crearCardSerie, es la siguiente
                    const card = crearCardSerie(serie);
                    if (card) {
                        grilla.appendChild(card);
                        continue;
                    }
                }
                //Agregamos placeholder por si no existe serie o no se pudo crear la tarjeta
                //Para ,mantener la grilla ordenada y evitar que queden espacios vacios
                const placeholder = document.createElement("article");
                placeholder.className = "serie-card serie-card--placeholder";
                placeholder.setAttribute("aria-hidden", "true");
                grilla.appendChild(placeholder);
            }

            item.appendChild(grilla);
            contenedor.appendChild(item);
        }

        const btnPrev = carrusel.querySelector(".carousel-control-prev");
        const btnNext = carrusel.querySelector(".carousel-control-next");

        const cantidadSlides = Math.ceil(series.length / SERIES_POR_SLIDE);
        //Muestra/oculta flechas según si hay más de 1 slide
        btnPrev?.classList.toggle("d-none", cantidadSlides <= 1);
        btnNext?.classList.toggle("d-none", cantidadSlides <= 1);
        //destruye el carrusel si ya existe
        const instanciaActual = window.bootstrap?.Carousel?.getInstance(carrusel);
        if (instanciaActual) {
            instanciaActual.dispose();
        }
        // bootstrap para el carusel de series, con autoplay cada 5 segundos y pausa en hover

        if (window.bootstrap?.Carousel) {
            const instanciaSeries = new window.bootstrap.Carousel(carrusel, {
                interval: false,
                ride: false,
                pause: false,
                wrap: true,
                touch: true
            });

                    //Limia el intervalo anterior para evitar multiples intervalos corriendo 
                //sI EXISTÍA UN AOPLAY ANTERIROR 
                    if (intervaloSeries) {
                clearInterval(intervaloSeries);
                intervaloSeries = null;
            }

            indiceSeriesActual = 0;
            carrusel.addEventListener("slid.bs.carousel", (event) => {
                indiceSeriesActual = typeof event.to === "number" ? event.to : indiceSeriesActual;
            });

            const iniciarIntervaloSeries = () => {
                if (intervaloSeries || cantidadSlides <= 1) {
                    return;
                }

                intervaloSeries = setInterval(() => {
                    const siguiente = (indiceSeriesActual + SERIES_SLIDES_POR_AVANCE) % cantidadSlides;
                    instanciaSeries.to(siguiente);
                }, SERIES_MS_ENTRE_AVANCES);
            };

            const pausarIntervaloSeries = () => {
                if (!intervaloSeries) {
                    return;
                }
                clearInterval(intervaloSeries);
                intervaloSeries = null;
            };
            //controla si paso el mouse sobre el corrusel para pausar o iniciar el autoplay
            carrusel.onmouseenter = () => pausarIntervaloSeries();
            carrusel.onmouseleave = () => iniciarIntervaloSeries();
            iniciarIntervaloSeries();
        }
    } catch (error) {
        console.error("Error al cargar series:", error);
        contenedor.innerHTML = "<p class='sin-resultados'>No se pudieron cargar las series</p>";
    }
}

/*
 * Crea la tarjeta visual de una serie y deja sus datos en cache. 
 */
function crearCardSerie(serie) {
    /* Eso sirve para ver detalle o guardar favorito sin volver a pedir datos. */
    seriesCache.set(serie.id, {
        id: serie.id,
        name: serie.name || "Sin titulo",
        first_air_date: serie.first_air_date || "Sin fecha",
        overview: serie.overview || "Sin sinopsis disponible",
        poster_path: serie.poster_path || null,
        genre_ids: serie.genre_ids || [],
        generos: serie.generos || []
    });

    const poster = serie.poster_path
        ? IMG_URL + serie.poster_path
        : "assets/img/sin-imagen.jpg";
    const titulo = serie.name || "Sin titulo";
    const estreno = serie.first_air_date || "Sin fecha";
    const enFavoritos = existeFavoritoSerie(serie.id);

    const card = document.createElement("article");
    card.className = "serie-card";
    card.innerHTML = `
        <img src="${poster}" alt="${titulo}" data-action="abrir-modal-detalle" data-id="${serie.id}" data-media-type="tv">
        <div class="serie-body">
            <h3>${titulo}</h3>
            <p>Estreno: ${estreno}</p>
            <div class="acciones">
                <button type="button" class="btn-detalle" data-action="abrir-modal-detalle" data-id="${serie.id}" data-media-type="tv">Ver mas</button>
                <button type="button" class="btn-favorito" data-action="toggle-favorito-serie" data-tipo="serie" data-id="${serie.id}">${enFavoritos ? "Quitar" : "Favorito"}</button>
            </div>
        </div>
    `;

    return card;
}

function existeFavoritoSerie(id) {
    return obtenerListaStorage(STORAGE_KEYS.series).some((item) => item.id === id);
}

/*
 * Igual que con peliculas: si ya estaba en favoritos lo saca,
 * si no estaba lo agrega. Ademas actualiza el texto del boton
 * para que el cambio se vea al instante.
 */
async function toggleFavoritoSeriePorId(id, boton) {
    const serie = seriesCache.get(id);
    if (!serie) {
        return;
    }

    const favoritos = obtenerListaStorage(STORAGE_KEYS.series);
    const index = favoritos.findIndex((item) => item.id === id);

    if (index >= 0) {
        favoritos.splice(index, 1);
        if (boton) {
            boton.textContent = "Favorito";
        }
    } else {
        let favoritoSerie = {
            id: serie.id,
            name: serie.name,
            first_air_date: serie.first_air_date,
            poster_path: serie.poster_path || null,
            media_type: "tv",
            generos: serie.generos || [],
            reparto: serie.reparto || [],
            personalClave: serie.personalClave || []
        };

        try {
            const detalle = await obtenerDetalleExtenso(id, "tv");
            favoritoSerie = { ...favoritoSerie, ...construirFavoritoDesdeDetalle(detalle, "tv") };
        } catch (error) {
            console.error("No se pudo enriquecer favorito de serie:", error);
        }

        favoritos.push(favoritoSerie);
        if (boton) {
            boton.textContent = "Quitar";
        }
    }

    guardarListaStorage(STORAGE_KEYS.series, favoritos);
    mostrarFavoritos();
    sincronizarBotonesFavoritoSeries();
}

