// Every constant of the contest. SI units; angles in radians, written here from degrees.
const deg = Math.PI / 180;

export const config = {
  dt: 1 / 60,            // physics step, s
  controlEvery: 3,       // step() is called every 3rd physics step: 20 Hz
  timeLimit: 60,         // s
  g: 9.81,
  g0: 9.81,              // used in the fuel flow formula

  dryMass: 30000,        // kg
  isp: 300,              // s
  thrustMax: 700000,     // N
  throttleMin: 0.4,
  throttleRate: 1.0,     // 1/s
  gimbalMax: 8 * deg,
  gimbalRate: 20 * deg,  // rad/s
  maxIgnitions: 3,

  radius: 2,             // body half-width, m
  engineBelow: 16,       // centre of mass to engine pivot and to the bottom end, m
  topAbove: 24,          // centre of mass to the top end, m
  pinAbove: 17,          // centre of mass to the catch pins, along the axis, m
  pinHalf: 3,            // body axis to each pin tip, m
  gyration2: 135,        // moment of inertia = mass * gyration2, m^2

  dragAxial: 6,          // kg/m
  dragLateral: 90,       // kg/m
  pressureAbove: 4,      // centre of pressure above the centre of mass, m
  angularDamping: 150000, // N m s

  armHeight: 60,         // m
  armHalfOpening: 6,     // both pin tips need |x| <= this at arm height, m
  tower: {x0: -24, x1: -14, height: 80},

  limits: {down: 3, sideways: 1.5, angle: 4 * deg, rate: 4 * deg},

  // Execution budget, in QuickJS interrupt checks per call.
  budget: {load: 2000, create: 2000, step: 200},
  memoryBytes: 32 * 1024 * 1024,
  stackBytes: 512 * 1024,
  sourceBytes: 64 * 1024,

  // Ranges the missions are drawn from, uniformly unless stated.
  ranges: {
    x: [30, 110],
    y: [420, 560],
    vx: [-8, 8],
    vy: [-80, -60],
    angle: [-12 * deg, 12 * deg],
    omega: [-2 * deg, 2 * deg],
    fuel: [5500, 6500],
    windSpeed: [3, 8],       // steady part, either direction, m/s
    gustCount: 3,
    gustAmplitude: [0.5, 1.5], // m/s each
    gustPeriod: [3, 12],     // s
    lossAfterBurn: [2, 8],   // s of engine-on time before thrust is lost
    lossDuration: [0.3, 0.7] // s
  },
  // Standard deviations of the normal measurement noise in tier 3.
  noise: {x: 0.3, y: 0.3, vx: 0.2, vy: 0.2, angle: 0.3 * deg, omega: 0.3 * deg}
};
