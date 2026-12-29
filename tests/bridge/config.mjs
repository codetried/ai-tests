export const rules = {
  span: 24, anchors: [[0,0],[24,0],[0,-4],[24,-4]],
  minY: -7, maxY: 7, minSpacing: 0.75, maxLength: 6,
  maxNodes: 64, maxBeams: 160, budget: 12000,
  materials: {
    // credits/m, kg/m, axial rigidity EA (N), force limits (N)
    road:  {price: 80, mass: 100, EA: 60000000, tension: 260000, compression: 230000},
    wood:  {price: 35, mass: 35, EA: 18000000, tension: 95000, compression: 75000},
    steel: {price: 160, mass: 80, EA: 95000000, tension: 650000, compression: 550000},
    cable: {price: 55, mass: 18, EA: 40000000, tension: 220000, compression: 0}
  },
  jointMass: 40, gravity: 9.81, water: -10, dampingTime: 0.0015,
  hz: 2400, fps: 30, seconds: 10,
  truck: {start: -4, halfBase: 1.65, initialSpeed: 3.5, maxSpeed: 4, force: 9000},
  firstTonnes: 5, stepTonnes: 5
}
