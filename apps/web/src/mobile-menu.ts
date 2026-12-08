/**
 * Close the mobile control drawer (phones, width ≤ 600px) if it is open, so
 * an action that moves the camera — starting a tour, picking a sky image —
 * leaves the sky in view.
 */
export function closeMobileMenu(): void {
  const controlsPanel = document.getElementById('controls');
  const panelToggleCollapsed = document.getElementById('panel-toggle-collapsed');
  if (controlsPanel && window.innerWidth <= 600) {
    controlsPanel.classList.remove('expanded');
    if (panelToggleCollapsed) {
      panelToggleCollapsed.textContent = '☰';
    }
  }
}
