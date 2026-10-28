const PROJECT_TERMS = /\b(erip|environmental|dashboard|project|akure|nigeria|lga|study area|map|layer|raster|geotiff|geo tiff|dataset|data source|rainfall|precipitation|chirps|hydrosheds|worldpop|worldcover|land cover|population|slope|drainage|flow accumulation|flow direction|flood(?:ing|ed|s)?|inundation|waterlogging|overflow|susceptibility|screening|exposure|building|osm|srtm|dem|heat|pollution|boundary|aoi|method|methodology|validation|validated|forecast|warning|resolution|crs|epsg|nodata|pixel|cell|postgis|postgres|api|backend|frontend|pipeline)\b/i;

const STOP_WORDS = new Set([
  "about", "after", "also", "and", "are", "can", "does", "for", "from", "have", "how", "into", "its", "more", "not", "our", "please", "show", "that", "the", "their", "this", "what", "when", "where", "which", "with", "would", "you", "your",
]);

const TERM_GROUPS = [
  ["rain", "rainfall", "precipitation", "chirps", "monthly"],
  ["people", "population", "worldpop", "residents", "exposure"],
  ["landcover", "land", "cover", "builtup", "built", "impervious", "worldcover"],
  ["flow", "drainage", "upstream", "accumulation", "hydrosheds", "direction"],
  ["risk", "flood", "inundation", "waterlogging", "overflow", "susceptibility", "screening", "hazard", "forecast", "warning", "probability", "event", "timing", "prediction", "historical", "rainfall"],
  ["timing", "happen", "happens", "happening", "occur", "occurs", "occurrence", "forecast", "predict", "prediction", "future", "event", "warning", "date", "time", "when"],
  ["accuracy", "validation", "validated", "observations", "records"],
  ["resolution", "scale", "crs", "epsg", "grid", "pixel", "cell", "nodata"],
  ["structure", "architecture", "backend", "frontend", "api", "postgres", "postgis", "react", "vite"],
];

const BASE_KNOWLEDGE = [
  {
    id: "project-overview",
    title: "ERIP project overview",
    reference: "README.md",
    tags: ["ERIP", "environmental intelligence", "project", "Akure", "dashboard"],
    content: "ERIP is the Environmental Risk Intelligence Platform. It combines public environmental datasets into an evidence-first spatial interface. The current implemented study area is Akure South LGA, Nigeria. The product is intended to support exploration of environmental screening layers, underlying evidence, sources, and methodology; it is not an operational warning service.",
  },
  {
    id: "study-area-coverage",
    title: "Study area and geographic coverage",
    reference: "data/README.md; docs/handoff.md",
    tags: ["Akure South", "Akure North", "coverage", "boundary", "AOI", "Lagos"],
    content: "The current analyzed area is Akure South LGA only. Akure North is not included in the current analysis. A wider source raster may cover more geography, but that does not mean ERIP has prepared or validated analysis there. Another LGA or state requires its own confirmed boundary, complete source coverage, and separately versioned processing run. The HydroSHEDS N00E000 tiles are the retained tiles recorded as covering Akure South. N00E050 files are reference files and do not cover Akure South.",
  },
  {
    id: "data-inventory",
    title: "Available datasets and raster inventory",
    reference: "data/README.md; data/source_register.json",
    tags: ["datasets", "rasters", "HydroSHEDS", "SRTM", "WorldCover", "WorldPop", "CHIRPS", "OSM"],
    content: "The tracked inventory includes HydroSHEDS v1 flow direction and flow accumulation for tile N00E000 at 3 arc-seconds; SRTMGL1 elevation at 1 arc-second (about 30 m); ESA WorldCover 2021 v2.0 at 10 m; WorldPop 2020 population-count data at nominal 100 m; 360 monthly CHIRPS v3 rainfall rasters from January 1991 through December 2020 at 0.05 degrees (about 5 km); and OpenStreetMap building, road, and infrastructure context. Prepared Akure South outputs are boundary-masked where appropriate. The HydroSHEDS source tiles remain at full extent to preserve upstream flow context. The source register reports header-derived file metadata such as CRS, bounds, dimensions, resolution, data type, NoData, and tags. OSM building extract date/provider is not recorded, and OSM completeness is unknown.",
  },
  {
    id: "screening-method",
    title: "Flood-susceptibility screening method",
    reference: "docs/flood_susceptibility_method.md",
    tags: ["flood", "susceptibility", "screening", "weights", "flow accumulation", "slope", "built-up fraction"],
    content: "The baseline relative susceptibility index uses a 100 m EPSG:32631 analysis grid and is H = 0.45*A + 0.35*S + 0.20*B. A is the within-Akure-South percentile rank of log1p(HydroSHEDS flow accumulation); S is the inverse percentile rank of slope in degrees derived from SRTM; B is the area-weighted fraction of ESA WorldCover class 50 (built-up) in each cell. The weights are provisional analyst choices, not learned or calibrated from flood observations. Rainfall, population, and building exposure are separate context/evidence and are not added to H. The screening index is relative and unvalidated; it is not flood probability.",
  },
  {
    id: "rainfall-context",
    title: "Historical rainfall layer",
    reference: "docs/flood_susceptibility_method.md; data/README.md",
    tags: ["rainfall", "CHIRPS", "historical", "monthly", "1991-2020", "resolution"],
    content: "The rainfall context is CHIRPS v3 monthly data for January 1991 through December 2020: 360 monthly rasters at native 0.05-degree spacing, approximately 5 km near the study area. It represents historical monthly rainfall context. It is not a storm-event observation, a live rainfall feed, or a forecast, and the coarse native grid must not be described as neighborhood-scale rainfall. Rainfall is displayed separately from the susceptibility index.",
  },
  {
    id: "exposure-context",
    title: "Population and mapped-building exposure",
    reference: "docs/flood_susceptibility_method.md; data/README.md",
    tags: ["WorldPop", "population", "OSM", "buildings", "exposure", "counts"],
    content: "WorldPop 2020 population counts and OpenStreetMap building-footprint touch counts are separate exposure indicators. Population is a modeled 2020 estimate, not a current census. OSM coverage and building capture date/provider are unknown; a missing mapped building does not establish that no building exists. Population and mapped-building counts do not increase the physical susceptibility index.",
  },
  {
    id: "limits-and-validation",
    title: "Interpretation limits and validation status",
    reference: "docs/flood_susceptibility_method.md; docs/end_to_end_review.md",
    tags: ["limits", "validation", "observations", "forecast", "warning", "probability", "accuracy"],
    content: "ERIP's current flood-susceptibility result is relative screening and remains unvalidated against an independent flood inventory. There is no documented local inventory of dated, geolocated flood events or surveyed flood depths/extents in the current project files. A map score is not a probability, depth, inundation extent, event timing, live warning, or forecast. Processing QA checks that data were prepared as intended; it does not establish predictive accuracy.",
  },
  {
    id: "future-heat-pollution",
    title: "Heat and pollution data readiness",
    reference: "docs/heat_pollution_source_decisions.md; docs/handoff.md",
    tags: ["heat", "pollution", "future data", "Landsat", "measurements"],
    content: "The project documentation identifies Landsat Collection 2 Level-2 Surface Temperature as a future heat-mapping source, but no scenes have been acquired for the current analysis. Local measured pollution observations are not available in the documented inventory. These domains must not be presented as implemented or measured ERIP layers until appropriate data are acquired and processed.",
  },
  {
    id: "system-architecture",
    title: "ERIP application and data architecture",
    reference: "README.md; backend/README.md; docs/deployment_runbook.md",
    tags: ["React", "Vite", "Node", "API", "PostgreSQL", "PostGIS", "raster", "backend", "frontend", "pipeline"],
    content: "The repository is a monorepo. The frontend is React with Vite, MapLibre, React Router, and TanStack Query. The API is a Node.js HTTP server. PostgreSQL/PostGIS stores AOI, dataset, processing-run, and layer metadata when configured. Raster assets and generated previews remain file-backed; Python/Rasterio prepares layers and samples raster values for the location-profile endpoint. The generated runtime layer_catalog.json is the API's dynamic source for layer metadata. The API provider configuration for this assistant is separate and must be stored in backend environment variables.",
  },
];

function tokenize(value) {
  return String(value || "")
    .toLocaleLowerCase("en")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .match(/[a-z0-9]+/g)
    ?.map((term) => ({ flooding: "flood", flooded: "flood", floods: "flood", inundation: "flood", waterlogging: "flood", overflow: "flood" }[term] || term))
    .filter((term) => term.length > 1 && !STOP_WORDS.has(term)) || [];
}

function sourceRegisterKnowledge(sourceRegister) {
  if (!Array.isArray(sourceRegister?.sources)) return [];
  return sourceRegister.sources.map((raster, index) => {
    const metadata = [
      `Path: ${raster.path}`,
      raster.driver ? `Format: ${raster.driver}` : "",
      raster.crs ? `CRS: ${raster.crs}` : "",
      raster.width && raster.height ? `Dimensions: ${raster.width} by ${raster.height} pixels` : "",
      raster.bands ? `Bands: ${raster.bands}` : "",
      raster.resolution ? `Pixel spacing: ${raster.resolution.join(", ")}` : "",
      raster.dtype ? `Data type: ${Array.isArray(raster.dtype) ? raster.dtype.join(", ") : raster.dtype}` : "",
      Object.hasOwn(raster, "nodata") ? `NoData header value: ${raster.nodata === null ? "not set" : raster.nodata}` : "",
      raster.bounds ? `Bounds in source CRS: ${raster.bounds.join(", ")}` : "",
      typeof raster.bytes === "number" ? `File size: ${raster.bytes} bytes` : "",
      typeof raster.covers_akure_south_bounds === "boolean"
        ? `Covers the Akure South boundary bounds: ${raster.covers_akure_south_bounds ? "yes" : "no"}`
        : "",
      raster.band_descriptions?.filter(Boolean).length ? `Band description: ${raster.band_descriptions.filter(Boolean).join(", ")}` : "",
      raster.tags && Object.keys(raster.tags).length ? `Header tags: ${JSON.stringify(raster.tags)}` : "",
      raster.units?.filter(Boolean).length ? `Band units: ${raster.units.filter(Boolean).join(", ")}` : "",
    ].filter(Boolean);
    const filename = String(raster.path || "Raster file").split("/").at(-1);
    return {
      id: `raster-register-${index + 1}`,
      title: `Raster header: ${filename}`,
      reference: "data/source_register.json",
      tags: ["raster", "GeoTIFF", raster.path, filename],
      content: `The tracked source register contains this raster's header-derived metadata. ${metadata.join(". ")}. The register records file metadata, not an interpretation of the pixel values.`,
    };
  });
}

function catalogKnowledge(dataCatalog) {
  if (!dataCatalog) return [];
  const records = [];
  const studyArea = dataCatalog.study_area || "Study area not named in runtime catalog";
  const summary = [
    `Runtime layer catalog for ${studyArea}.`,
    dataCatalog.method_version ? `Method version: ${dataCatalog.method_version}.` : "",
    dataCatalog.method_status ? `Method status: ${dataCatalog.method_status}.` : "",
    dataCatalog.grid ? `Analysis grid metadata: ${JSON.stringify(dataCatalog.grid)}.` : "",
    dataCatalog.class_thresholds_tertiles ? `Relative class thresholds: ${JSON.stringify(dataCatalog.class_thresholds_tertiles)}.` : "",
  ].filter(Boolean).join(" ");
  records.push({
    id: "runtime-catalog-summary",
    title: "Current runtime layer catalog",
    reference: "ERIP runtime layer catalog",
    tags: ["runtime", "catalog", "study area", studyArea],
    content: summary,
  });

  for (const layer of dataCatalog.layers || []) {
    const details = [
      `Layer ID: ${layer.id}`,
      `Name: ${layer.title || layer.id}`,
      layer.domain ? `Domain: ${layer.domain}` : "",
      layer.source ? `Source: ${layer.source}` : "",
      layer.source_date ? `Source date: ${layer.source_date}` : "",
      layer.native_resolution ? `Native resolution: ${layer.native_resolution}` : "",
      layer.analysis_resolution ? `Analysis resolution: ${layer.analysis_resolution}` : "",
      layer.crs ? `CRS: ${layer.crs}` : "",
      layer.units ? `Units: ${layer.units}` : "",
      layer.method ? `Method: ${layer.method}` : "",
      layer.caveat ? `Caveat: ${layer.caveat}` : "",
      layer.weighting ? `Weighting: ${JSON.stringify(layer.weighting)}` : "",
      layer.available === false ? "Availability: not available" : "Availability: listed as available",
    ].filter(Boolean);
    records.push({
      id: `runtime-layer-${String(layer.id || records.length).replace(/[^a-z0-9-]/gi, "-")}`,
      title: `Runtime layer: ${layer.title || layer.id}`,
      reference: "ERIP runtime layer catalog",
      links: Array.isArray(layer.source_links) ? layer.source_links : [],
      tags: ["layer", layer.id, layer.title, layer.domain, layer.source],
      content: details.join(". "),
    });
  }
  return records;
}

export function buildAssistantKnowledge({ sourceRegister = null, dataCatalog = null } = {}) {
  return [
    ...BASE_KNOWLEDGE,
    ...sourceRegisterKnowledge(sourceRegister),
    ...catalogKnowledge(dataCatalog),
  ].map((record) => ({
    ...record,
    searchText: `${record.title} ${record.tags.join(" ")} ${record.content}`,
    searchTokens: new Set(tokenize(`${record.title} ${record.tags.join(" ")} ${record.content}`)),
  }));
}

export function retrieveAssistantKnowledge(question, knowledge, limit = 5) {
  const questionTokens = new Set(tokenize(question));
  if (!questionTokens.size) return [];
  const expanded = new Set(questionTokens);
  for (const group of TERM_GROUPS) {
    if (group.some((term) => questionTokens.has(term))) {
      for (const term of group) expanded.add(term);
    }
  }

  return knowledge
    .map((record) => {
      let score = 0;
      for (const term of expanded) {
        if (record.searchTokens.has(term)) score += questionTokens.has(term) ? 2 : 1;
      }
      const titleTokens = tokenize(record.title);
      if (titleTokens.some((term) => questionTokens.has(term))) score += 2;
      return { ...record, score };
    })
    .filter((record) => record.score > 0)
    .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title))
    .slice(0, limit);
}

export function isERIPQuestion(question) {
  return PROJECT_TERMS.test(question);
}

export function publicAssistantSources(records) {
  const sources = new Map();
  for (const record of records) {
    sources.set(record.id, {
      id: record.id,
      title: record.title,
      reference: record.reference,
      links: record.links || [],
    });
  }
  return [...sources.values()];
}

