import mermaid from 'mermaid';

export function initMermaid() {
  mermaid.initialize({
    startOnLoad: false,
    theme: 'dark',
    themeVariables: {
      primaryColor: '#7c3aed',
      primaryTextColor: '#e8e8f0',
      primaryBorderColor: '#00d4ff',
      lineColor: '#8888aa',
      secondaryColor: '#1a1a2e',
      tertiaryColor: '#12121e',
      background: '#0a0a14',
      mainBkg: '#12121e',
      nodeBorder: '#00d4ff',
      clusterBkg: '#1a1a2e',
      clusterBorder: '#2a2a3e',
      titleColor: '#e8e8f0',
      edgeLabelBackground: '#1a1a2e',
    },
    flowchart: { curve: 'basis', padding: 15 },
    sequence: { mirrorActors: false },
  });
}
