// Tipos do motor de matching do Click.
// Só sintaxe de tipos apagável (roda com `node --experimental-strip-types`).

/** Coordenada WGS84 em graus decimais. */
export type LatLng = { lat: number; lng: number };

/** Dia da semana (ISO, segunda primeiro). */
export type Weekday = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

export const WEEKDAYS: readonly Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

/** Horário do dia no formato "HH:MM" (24h, fuso local da cidade). */
export type ClockTime = string;

/** Janela de chegada ao destino desejada pelo passageiro. */
export type TimeWindow = { earliest: ClockTime; latest: ClockTime };

/** Uma parada na rota do motorista: embarque ou desembarque de um passageiro. */
export type Stop = {
  id: string;
  passengerId: string;
  kind: 'pickup' | 'dropoff';
  location: LatLng;
  /** Só em desembarques: janela de chegada que o passageiro assinou. Respeitada em reotimizações. */
  window?: TimeWindow;
  /**
   * Minutos extras para sair da via principal até a porta e voltar. Estimado pelo
   * matcher quando o provider não conhece a malha (haversine); com OSRM, 0.
   */
  accessMinutes?: number;
  /**
   * Ponto da via principal de onde o carro sai até a porta (e para onde volta).
   * Quando presente, as pernas da rota usam `anchor` e o trecho até a porta entra
   * em `accessMinutes` — modelo A → R → porta → R → B, sem contar o desvio duas vezes.
   */
  anchor?: LatLng;
};

/** Motorista com sua rota base (casa → trabalho) e o grupo atual. */
export type Driver = {
  id: string;
  name: string;
  /** Média de avaliações, 1–5. */
  rating: number;
  origin: LatLng;
  destination: LatLng;
  /** Horário de chegada ao destino. Fixo: com desvio, o motorista sai mais cedo. */
  arrivalTime: ClockTime;
  days: Weekday[];
  /** Assentos oferecidos a passageiros (sem contar o motorista). */
  seats: number;
  /** Sequência atual de paradas dos passageiros já no grupo. */
  stops: Stop[];
  /** Polilinha real da rota base (OSRM). Sem ela, usa segmentos retos entre as paradas. */
  routeLine?: LatLng[];
  /** Custo por km próprio do veículo (sobrescreve o padrão do pricing). */
  costPerKm?: number;
  /**
   * Desvio máximo aceito por este motorista, minutos (escolhido ao publicar a carona).
   * Sem valor, vale `MatchOptions.maxDriverDetourMinutes`.
   */
  maxDetourMinutes?: number;
  /**
   * Limite de passageiros a buscar (paradas de embarque) neste grupo. Com o limite
   * atingido o grupo não aceita mais ninguém, mesmo com assento livre. Sem valor: só `seats`.
   */
  maxStops?: number;
};

/** Pedido do passageiro: a "Minha rotina". */
export type PassengerRequest = {
  id: string;
  passengerId: string;
  name?: string;
  origin: LatLng;
  destination: LatLng;
  days: Weekday[];
  arrivalWindow: TimeWindow;
  /** Horário preferido dentro da janela (padrão: `arrivalWindow.latest`). */
  preferredArrival?: ClockTime;
};

/** Como o passageiro chega ao ponto: na porta (sem caminhar) ou num ponto da rota do motorista. */
export type PointMode = 'door' | 'route_point';

export type MatchPoint = {
  location: LatLng;
  mode: PointMode;
  /** Caminhada estimada em metros (0 quando `door`). */
  walkMeters: number;
  /** Horário estimado de passagem do carro, "HH:MM". */
  time: ClockTime;
};

/**
 * Cota de rateio + taxa da plataforma, sempre em linhas separadas (recibo).
 * Ver backend/matching/pricing.ts e docs/seguranca/regulatorio.md (5.1 e 5.4).
 */
export type PriceBreakdown = {
  /** R$/km usado no rateio (já limitado ao teto público). */
  costPerKm: number;
  /** R$/km estimado do veículo antes do teto. */
  estimatedCostPerKm: number;
  /** O teto de R$/km foi aplicado. */
  costPerKmCapped: boolean;
  sharedKm: number;
  /** Dias com viagem no mês. */
  ridesPerMonth: number;
  /** Passageiros no carro, contando este. */
  passengers: number;
  /** passengers + 1 (o motorista paga a parte dele). */
  occupants: number;
  /** Cota mensal de rateio — repassada ao motorista, viagem a viagem. */
  costShare: number;
  /** Cota liberada ao motorista por viagem confirmada pelo PIN. */
  sharePerRide: number;
  /** Taxa da plataforma Click, cobrada à parte do passageiro (receita do Click). */
  platformFee: number;
  /** Total pago pelo passageiro no mês = cota + taxa. */
  total: number;
};

export type PassengerImpact = { passengerId: string; extraMinutes: number };

/** Resultado de um match compatível. */
export type Match = {
  requestId: string;
  driverId: string;
  driverName: string;
  driverRating: number;
  pickup: MatchPoint;
  dropoff: MatchPoint;
  /** Desvio total do motorista em relação à rota direta, minutos (inclui paradas). */
  detourMinutes: number;
  /** Quanto este passageiro acrescenta ao trajeto atual do motorista, minutos. */
  addedMinutes: number;
  /** Caminhada total (embarque + desembarque), metros. */
  walkMeters: number;
  driverDeparture: ClockTime;
  /** Chegada do motorista ao destino final (fixa). */
  driverArrival: ClockTime;
  commonDays: Weekday[];
  /** Ocupantes do carro com este passageiro, motorista incluso. */
  occupants: number;
  seatsLeft: number;
  sharedKm: number;
  monthlyPrice: number;
  priceBreakdown: PriceBreakdown;
  /** Nova sequência de paradas, já reotimizada. */
  stops: Stop[];
  /** Tempo extra imposto a cada passageiro que já estava no grupo. */
  passengerImpacts: PassengerImpact[];
};

export type RejectionReason =
  | 'no_common_days'
  | 'car_full'
  | 'already_in_group'
  | 'out_of_corridor'
  | 'detour_too_long'
  | 'passenger_delay'
  | 'time_window';
