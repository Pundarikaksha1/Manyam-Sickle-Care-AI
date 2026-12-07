import { useI18n } from "./i18n";
import React from 'react';
import { MapContainer, CircleMarker, Popup, ImageOverlay } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
const schematic = `<svg xmlns="http://www.w3.org/2000/svg" width="700" height="500"><rect width="700" height="500" fill="#e1ecdf"/><g fill="none" stroke="#cfdec9" stroke-width="30"><path d="M0 70Q200 230 300 60T700 160M0 450Q200 270 420 400T700 300"/></g><path d="M180 0Q370 140 310 240T460 500" fill="none" stroke="#a6d0da" stroke-width="10"/><path d="M0 250Q170 200 290 280T700 170" fill="none" stroke="#fff" stroke-width="6"/><text x="25" y="35" fill="#7e947d" font-size="13" font-family="sans-serif">ILLUSTRATIVE REGIONAL MAP · NOT FOR NAVIGATION</text></svg>`;
export default function RegionalMap({
  villages,
  selected,
  onSelect
}) {
  const {
    tr: translateUI
  } = useI18n();
  return <MapContainer crs={L.CRS.Simple} bounds={[[0, 0], [500, 700]]} minZoom={-1} maxZoom={2} scrollWheelZoom={false} style={{
    height: 500,
    width: '100%',
    background: '#e1ecdf'
  }}><ImageOverlay url={'data:image/svg+xml,' + encodeURIComponent(schematic.replace('ILLUSTRATIVE REGIONAL MAP · NOT FOR NAVIGATION',translateUI('ILLUSTRATIVE REGIONAL MAP · NOT FOR NAVIGATION')))} bounds={[[0, 0], [500, 700]]} />{translateUI(villages.map(v => <CircleMarker key={v.name} center={[500 - v.y * 5, v.x * 7]} radius={selected.name === v.name ? 14 : 10} pathOptions={{
      color: '#0d8e7e',
      fillColor: '#12b49b',
      fillOpacity: .7,
      weight: 2
    }} eventHandlers={{
      click: () => onSelect(v)
    }}><Popup><b>{translateUI(v.name)}</b><br />{translateUI(v.coverage)}{translateUI("% sample coverage")}<br />{translateUI("Aggregated synthetic records only")}</Popup></CircleMarker>))}</MapContainer>;
}
