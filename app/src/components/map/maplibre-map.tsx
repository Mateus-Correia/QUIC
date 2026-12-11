'use dom';

import 'maplibre-gl/dist/maplibre-gl.css';

import { IS_DOM } from 'expo/dom';
import maplibregl from 'maplibre-gl';
import { useEffect, useRef } from 'react';

import type { MapColors, MapInsets, MapMarker, MapPoint, MapRoute } from './types';

/**
 * Mapa do Click: MapLibre GL + estilos vetoriais do OpenFreeMap (gratuitos, sem chave,
 * uso comercial permitido). É um componente DOM do Expo: roda direto na web e dentro
 * de um WebView no iOS/Android (inclusive no Expo Go). Trocar por expo-maps no futuro
 * não muda a interface de props (veja map-view.tsx).
 */
type Props = {
  center: MapPoint;
  zoom?: number;
  markers?: MapMarker[];
  routes?: MapRoute[];
  /** Enquadra marcadores e rotas (quando há algum). */
  fit?: boolean;
  insets?: MapInsets;
  dark?: boolean;
  colors: MapColors;
  onPress?: (point: MapPoint) => Promise<void>;
  onMarkerPress?: (id: string) => Promise<void>;
  dom?: import('expo/dom').DOMProps;
};

const STYLE = {
  light: 'https://tiles.openfreemap.org/styles/positron',
  dark: 'https://tiles.openfreemap.org/styles/dark',
};

const NO_INSETS: MapInsets = { top: 0, bottom: 0, left: 0, right: 0 };

function markerElement(m: MapMarker, c: MapColors) {
  // Pinos em CSS puro: pontas da viagem em tinta escura, embarque/desembarque em amarelo queimado.
  const el = document.createElement('div');
  const shadow = 'box-shadow:0 2px 6px rgba(0,0,0,.35);box-sizing:border-box;';
  const css: Record<MapMarker['kind'], string> = {
    origin: `${shadow}width:18px;height:18px;border-radius:50%;background:${c.surface};border:5px solid ${c.ink}`,
    destination: `${shadow}width:18px;height:18px;border-radius:3px;background:${c.ink};border:4px solid ${c.surface}`,
    pickup: `${shadow}width:22px;height:22px;border-radius:50%;background:${c.primary};border:3px solid ${c.ink}`,
    dropoff: `${shadow}width:22px;height:22px;border-radius:3px;background:${c.primary};border:3px solid ${c.ink}`,
    stop: `${shadow}width:14px;height:14px;border-radius:50%;background:${c.surface};border:3px solid ${c.primary}`,
    me: `${shadow}width:18px;height:18px;border-radius:50%;background:#2F80ED;border:3px solid #fff`,
  };
  el.style.cssText = `${css[m.kind]};cursor:pointer`;
  if (m.label) el.title = m.label;
  return el;
}

function routesData(routes: MapRoute[]): maplibregl.GeoJSONSourceSpecification['data'] {
  return {
    type: 'FeatureCollection',
    features: routes.map((r) => ({
      type: 'Feature',
      properties: { id: r.id, tone: r.tone },
      geometry: { type: 'LineString', coordinates: r.points.map((p) => [p.lng, p.lat]) },
    })),
  };
}

export default function MaplibreMap(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const pins = useRef<maplibregl.Marker[]>([]);
  // isStyleLoaded() fica falso enquanto houver tiles carregando; o que importa aqui é o estilo.
  const styleReady = useRef(false);
  const styleDark = useRef(props.dark ?? false);
  const latest = useRef(props);
  const { dark = false } = props;

  // Desenha rotas e pinos a partir das props mais recentes.
  function apply(refit: boolean) {
    const m = map.current;
    if (!m || !styleReady.current) return;
    const { markers = [], routes = [], colors, fit = true, insets = NO_INSETS } = latest.current;

    const data = routesData(routes);
    const src = m.getSource('click-routes') as maplibregl.GeoJSONSource | undefined;
    if (src) src.setData(data);
    else m.addSource('click-routes', { type: 'geojson', data });

    const layers: maplibregl.LineLayerSpecification[] = [
      {
        id: 'click-muted',
        type: 'line',
        source: 'click-routes',
        filter: ['==', ['get', 'tone'], 'muted'],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': colors.routeMuted, 'line-width': 4 },
      },
      {
        id: 'click-walk',
        type: 'line',
        source: 'click-routes',
        filter: ['==', ['get', 'tone'], 'walk'],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': colors.ink, 'line-width': 3, 'line-dasharray': [0.2, 2] },
      },
      {
        // Contorno escuro por baixo da rota principal: leitura em qualquer fundo.
        id: 'click-casing',
        type: 'line',
        source: 'click-routes',
        filter: ['==', ['get', 'tone'], 'primary'],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': colors.ink, 'line-width': 9 },
      },
      {
        id: 'click-main',
        type: 'line',
        source: 'click-routes',
        filter: ['==', ['get', 'tone'], 'primary'],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': colors.route, 'line-width': 5.5 },
      },
    ];
    for (const l of layers) {
      if (!m.getLayer(l.id)) m.addLayer(l);
      else m.setPaintProperty(l.id, 'line-color', l.paint!['line-color']);
    }

    pins.current.forEach((p) => p.remove());
    pins.current = markers.map((mk) => {
      const el = markerElement(mk, colors);
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        void latest.current.onMarkerPress?.(mk.id);
      });
      return new maplibregl.Marker({ element: el }).setLngLat([mk.point.lng, mk.point.lat]).addTo(m);
    });

    if (!refit || !fit) return;
    const pts = [...markers.map((x) => x.point), ...routes.flatMap((r) => r.points)];
    const padding = { top: insets.top + 40, bottom: insets.bottom + 40, left: insets.left + 32, right: insets.right + 32 };
    if (pts.length > 1) {
      const b = new maplibregl.LngLatBounds();
      pts.forEach((p) => b.extend([p.lng, p.lat]));
      m.fitBounds(b, { padding, maxZoom: 15.5, duration: 600 });
    } else if (pts.length === 1) {
      // `offset` e não `padding`: no easeTo o padding fica gravado na câmera e se somaria
      // ao do próximo fitBounds, que então não cabe no mapa e é ignorado.
      const offset: [number, number] = [(padding.left - padding.right) / 2, (padding.top - padding.bottom) / 2];
      m.easeTo({ center: [pts[0].lng, pts[0].lat], zoom: 15, offset, duration: 600 });
    }
  }

  // Cria o mapa uma vez.
  useEffect(() => {
    if (!host.current || map.current) return;
    const { center, zoom = 12.5 } = latest.current;
    const m = new maplibregl.Map({
      container: host.current,
      style: dark ? STYLE.dark : STYLE.light,
      center: [center.lng, center.lat],
      zoom,
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
    });
    m.touchZoomRotate.disableRotation();
    m.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');
    m.on('style.load', () => {
      styleReady.current = true;
      apply(true);
    });
    m.on('click', (e) => void latest.current.onPress?.({ lat: e.lngLat.lat, lng: e.lngLat.lng }));
    map.current = m;
    return () => {
      pins.current.forEach((p) => p.remove());
      m.remove();
      map.current = null;
    };
    // O mapa é criado uma vez; mudanças de dados passam por apply().
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Tema claro/escuro: troca o estilo; 'style.load' redesenha rotas e pinos.
  useEffect(() => {
    if (!map.current || styleDark.current === dark) return;
    styleDark.current = dark;
    styleReady.current = false;
    // diff: false garante um 'style.load' novo (com diff o MapLibre pode trocar sem disparar o evento).
    map.current.setStyle(dark ? STYLE.dark : STYLE.light, { diff: false });
  }, [dark]);

  // Dados mudaram: guarda as props e redesenha (com novo enquadramento).
  useEffect(() => {
    latest.current = props;
    apply(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.markers, props.routes, props.fit, props.insets?.top, props.insets?.bottom, props.colors]);

  return (
    <div style={{ position: 'absolute', inset: 0, margin: 0, overflow: 'hidden' }}>
      {/* No WebView (iOS/Android) o documento é só o mapa; na web ele divide a página com o app. */}
      <style>{`${IS_DOM ? `html,body{margin:0;padding:0;height:100%;overflow:hidden;background:${dark ? '#13100B' : '#F2EFE9'}}` : ''}
.maplibregl-ctrl-attrib{font-size:10px}`}</style>
      <div ref={host} style={{ position: 'absolute', inset: 0 }} />
    </div>
  );
}
