// Dados simulados de Florianópolis / São José para o app e para testes.
// Nomes fictícios. Coordenadas reais de bairros (aproximadas ao centro do bairro).

import type { Driver, LatLng, PassengerRequest, Weekday } from './types.ts';

/** Pontos de referência reais da Grande Florianópolis. */
export const PLACES = {
  centro: { lat: -27.5969, lng: -48.5495 }, // Praça XV de Novembro
  trindade: { lat: -27.588, lng: -48.522 },
  ufsc: { lat: -27.6008, lng: -48.5196 }, // Reitoria da UFSC
  campeche: { lat: -27.678, lng: -48.487 },
  rioTavares: { lat: -27.645, lng: -48.48 },
  costeira: { lat: -27.638, lng: -48.517 }, // Costeira do Pirajubaé
  sacoDosLimoes: { lat: -27.6115, lng: -48.5375 },
  lagoa: { lat: -27.603, lng: -48.468 }, // Lagoa da Conceição (centrinho)
  corregoGrande: { lat: -27.6, lng: -48.496 },
  itacorubi: { lat: -27.583, lng: -48.505 }, // polo ACATE/Tecnópolis
  santaMonica: { lat: -27.59, lng: -48.511 },
  sacoGrande: { lat: -27.545, lng: -48.505 },
  sapiens: { lat: -27.4426, lng: -48.4979 }, // Sapiens Parque
  kobrasol: { lat: -27.5935, lng: -48.615 }, // São José
  campinas: { lat: -27.596, lng: -48.61 }, // São José
  barreiros: { lat: -27.572, lng: -48.618 }, // São José
  estreito: { lat: -27.5925, lng: -48.585 },
  capoeiras: { lat: -27.596, lng: -48.59 },
  coqueiros: { lat: -27.608, lng: -48.578 },
} satisfies Record<string, LatLng>;

const WEEK: Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri'];

export const FIXTURE_DRIVERS: Driver[] = [
  {
    id: 'drv-ana',
    name: 'Ana Ribeiro',
    rating: 4.9,
    origin: PLACES.campeche,
    destination: PLACES.centro,
    arrivalTime: '08:00',
    days: WEEK,
    seats: 3,
    stops: [],
  },
  {
    id: 'drv-bruno',
    name: 'Bruno Martins',
    rating: 4.7,
    origin: PLACES.kobrasol,
    destination: PLACES.ufsc,
    arrivalTime: '07:50',
    days: WEEK,
    seats: 4,
    stops: [
      { id: 'sub-01:pickup', passengerId: 'pax-helena', kind: 'pickup', location: { lat: -27.5928, lng: -48.586 } },
      {
        id: 'sub-01:dropoff',
        passengerId: 'pax-helena',
        kind: 'dropoff',
        location: { lat: -27.599, lng: -48.526 }, // Carvoeira
        window: { earliest: '07:20', latest: '07:55' },
      },
    ],
  },
  {
    id: 'drv-carla',
    name: 'Carla Mendes',
    rating: 4.8,
    origin: PLACES.trindade,
    destination: PLACES.sapiens,
    arrivalTime: '08:30',
    days: ['mon', 'tue', 'wed', 'thu'],
    seats: 3,
    stops: [],
  },
  {
    id: 'drv-diego',
    name: 'Diego Farias',
    rating: 4.6,
    origin: PLACES.lagoa,
    destination: PLACES.centro,
    arrivalTime: '08:00',
    days: WEEK,
    seats: 4,
    stops: [],
  },
  {
    id: 'drv-fernanda',
    name: 'Fernanda Costa',
    rating: 5.0,
    origin: PLACES.rioTavares,
    destination: PLACES.itacorubi,
    arrivalTime: '08:15',
    days: ['mon', 'wed', 'fri'],
    seats: 3,
    stops: [],
  },
  {
    id: 'drv-eduardo',
    name: 'Eduardo Lima',
    rating: 4.5,
    origin: PLACES.campinas,
    destination: PLACES.centro,
    arrivalTime: '08:00',
    days: WEEK,
    seats: 2,
    stops: [
      { id: 'sub-02:pickup', passengerId: 'pax-otavio', kind: 'pickup', location: { lat: -27.5945, lng: -48.595 } },
      { id: 'sub-03:pickup', passengerId: 'pax-sofia', kind: 'pickup', location: { lat: -27.5935, lng: -48.575 } },
      { id: 'sub-02:dropoff', passengerId: 'pax-otavio', kind: 'dropoff', location: { lat: -27.597, lng: -48.551 } },
      { id: 'sub-03:dropoff', passengerId: 'pax-sofia', kind: 'dropoff', location: { lat: -27.5965, lng: -48.548 } },
    ],
  },
];

const req = (
  id: string,
  name: string,
  origin: LatLng,
  destination: LatLng,
  days: Weekday[],
  earliest: string,
  latest: string,
): PassengerRequest => ({
  id: `req-${id}`,
  passengerId: `pax-${id}`,
  name,
  origin,
  destination,
  days,
  arrivalWindow: { earliest, latest },
});

export const FIXTURE_REQUESTS: PassengerRequest[] = [
  req('juliana', 'Juliana Prado', PLACES.costeira, { lat: -27.595, lng: -48.548 }, WEEK, '07:40', '08:05'),
  req('marcos', 'Marcos Teixeira', PLACES.sacoDosLimoes, { lat: -27.5985, lng: -48.5505 }, WEEK, '07:45', '08:10'),
  req('larissa', 'Larissa Antunes', { lat: -27.594, lng: -48.598 }, { lat: -27.6003, lng: -48.5205 }, WEEK, '07:30', '08:00'),
  req('pedro', 'Pedro Vieira', PLACES.coqueiros, { lat: -27.601, lng: -48.519 }, ['mon', 'wed', 'fri'], '07:30', '08:00'),
  req('beatriz', 'Beatriz Nunes', { lat: -27.58, lng: -48.5195 }, { lat: -27.444, lng: -48.4985 }, WEEK, '08:00', '08:40'),
  req('thiago', 'Thiago Rocha', { lat: -27.545, lng: -48.513 }, { lat: -27.443, lng: -48.4975 }, ['tue', 'thu'], '08:00', '08:40'),
  req('camila', 'Camila Duarte', { lat: -27.601, lng: -48.472 }, { lat: -27.596, lng: -48.548 }, WEEK, '07:40', '08:10'),
  req('lucas', 'Lucas Barcelos', PLACES.corregoGrande, { lat: -27.584, lng: -48.506 }, ['mon', 'wed', 'fri'], '07:50', '08:20'),
  req('isabela', 'Isabela Freitas', PLACES.barreiros, { lat: -27.595, lng: -48.55 }, WEEK, '07:40', '08:10'),
  req('rodrigo', 'Rodrigo Albuquerque', PLACES.kobrasol, PLACES.ufsc, ['sat', 'sun'], '07:30', '08:00'),
];
