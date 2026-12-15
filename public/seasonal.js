// Compatibility for clients that still have the old page scripts cached.
// Never activate a holiday theme.
export function startSeasonal(){
  delete document.documentElement.dataset.bbSeason;
  document.querySelectorAll(".seasonal-scene").forEach(scene=>scene.remove());
}
