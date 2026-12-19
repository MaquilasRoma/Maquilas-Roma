const fs = require('fs');
const esbuild = require('esbuild');

console.log('Reading src/app-core.js...');
let code = fs.readFileSync('src/app-core.js', 'utf8');

// 1. Define the icons and components before function Vu()
const newComponents = `
// ==================== ICONS FOR NEW FEATURES ====================
var SafeCheckIcon = ({ className = "w-4 h-4" }) => (0,k.jsxs)("svg", { className, fill: "none", stroke: "currentColor", viewBox: "0 0 24 24", children: [
  (0,k.jsx)("path", { strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", d: "M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" })
]});

var SafeGasIcon = ({ className = "w-4 h-4" }) => (0,k.jsxs)("svg", { className, fill: "none", stroke: "currentColor", viewBox: "0 0 24 24", children: [
  (0,k.jsx)("path", { strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", d: "M3 4a1 1 0 011-1h6a1 1 0 011 1v16a1 1 0 01-1 1H4a1 1 0 01-1-1V4zm11 1h4a2 2 0 012 2v6a2 2 0 01-2 2h-1m3-3h-3M5 8h4M7 3v4" })
]});

var SafeEditIcon = ({ className = "w-4 h-4" }) => (0,k.jsxs)("svg", { className, fill: "none", stroke: "currentColor", viewBox: "0 0 24 24", children: [
  (0,k.jsx)("path", { strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", d: "M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" })
]});

var SafeGaugeIcon = ({ className = "w-4 h-4" }) => (0,k.jsxs)("svg", { className, fill: "none", stroke: "currentColor", viewBox: "0 0 24 24", children: [
  (0,k.jsx)("path", { strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", d: "M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" })
]});

// ==================== EDIT ODOMETER MODAL ====================
var EditOdometerModal = ({ isOpen, onClose, initialVehicleId }) => {
  let { vehicles, updateVehicleOdometer, activeVehicle } = M();
  let defaultVeh = initialVehicleId 
    ? (vehicles.find(v => v.id === initialVehicleId) || vehicles[0])
    : (activeVehicle || vehicles[0]);
  let [selectedId, setSelectedId] = (0,_.useState)(defaultVeh?.id || "veh-01");
  let currentVeh = vehicles.find(v => v.id === selectedId) || vehicles[0];
  let [newKm, setNewKm] = (0,_.useState)(currentVeh?.currentOdometerKm || 0);
  let [reason, setReason] = (0,_.useState)("Ajuste manual de odómetro / Verificación de tacógrafo");
  let [savedSuccess, setSavedSuccess] = (0,_.useState)("");

  (0,_.useEffect)(() => {
    if (currentVeh) {
      setNewKm(currentVeh.currentOdometerKm || 0);
    }
  }, [selectedId, isOpen]);

  if (!isOpen) return null;

  let currentKm = currentVeh?.currentOdometerKm || 0;
  let diff = Number(newKm) - currentKm;

  let handleSave = (e) => {
    e.preventDefault();
    if (isNaN(newKm) || Number(newKm) < 0) {
      alert("Por favor ingresa un kilometraje válido (número positivo).");
      return;
    }
    updateVehicleOdometer(selectedId, Number(newKm), reason);
    setSavedSuccess("¡Odómetro actualizado exitosamente a " + Number(newKm).toLocaleString() + " km!");
    setTimeout(() => {
      setSavedSuccess("");
      onClose();
    }, 1100);
  };

  return (0,k.jsx)("div", {
    className: "fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm animate-fadeIn",
    children: (0,k.jsxs)("div", {
      className: "bg-slate-900 border border-slate-700/80 rounded-3xl p-6 max-w-lg w-full shadow-2xl relative space-y-5 text-slate-100",
      children: [
        (0,k.jsxs)("div", {
          className: "flex items-center justify-between border-b border-slate-800 pb-4",
          children: [
            (0,k.jsxs)("div", {
              className: "flex items-center gap-3",
              children: [
                (0,k.jsx)("div", {
                  className: "w-10 h-10 rounded-2xl bg-blue-600/20 border border-blue-500/40 flex items-center justify-center text-blue-400 font-bold",
                  children: (0,k.jsx)(SafeGaugeIcon, { className: "w-5 h-5 text-blue-400" })
                }),
                (0,k.jsxs)("div", {
                  children: [
                    (0,k.jsx)("h3", { className: "text-base font-bold text-white", children: "Modificar Odómetro de Unidad" }),
                    (0,k.jsx)("p", { className: "text-xs text-slate-400", children: "Ajuste manual del kilometraje acumulado en tacógrafo" })
                  ]
                })
              ]
            }),
            (0,k.jsx)("button", {
              onClick: onClose,
              className: "text-slate-400 hover:text-white p-2 rounded-xl hover:bg-slate-800 transition-colors cursor-pointer",
              children: "✕"
            })
          ]
        }),
        (0,k.jsxs)("form", {
          onSubmit: handleSave,
          className: "space-y-4",
          children: [
            (0,k.jsxs)("div", {
              className: "space-y-1.5",
              children: [
                (0,k.jsx)("label", { className: "text-xs font-bold text-slate-300", children: "Seleccionar Unidad / Vehículo:" }),
                (0,k.jsx)("select", {
                  value: selectedId,
                  onChange: e => setSelectedId(e.target.value),
                  className: "w-full h-11 bg-slate-950 border border-slate-700 rounded-xl px-3 text-sm text-white focus:outline-none focus:border-blue-500 font-mono cursor-pointer",
                  children: vehicles.map(v => (0,k.jsxs)("option", {
                    value: v.id,
                    children: [v.plate, " — ", v.model, " (Actual: ", (v.currentOdometerKm || 0).toLocaleString(), " km)"]
                  }, v.id))
                })
              ]
            }),
            (0,k.jsxs)("div", {
              className: "grid grid-cols-2 gap-3 p-3.5 bg-slate-950/60 rounded-2xl border border-slate-800",
              children: [
                (0,k.jsxs)("div", {
                  children: [
                    (0,k.jsx)("span", { className: "text-[11px] text-slate-400 block", children: "Odómetro Actual:" }),
                    (0,k.jsxs)("span", { className: "text-base font-bold font-mono text-slate-300", children: [currentKm.toLocaleString(), " km"] })
                  ]
                }),
                (0,k.jsxs)("div", {
                  children: [
                    (0,k.jsx)("span", { className: "text-[11px] text-slate-400 block", children: "Variación:" }),
                    (0,k.jsxs)("span", {
                      className: "text-sm font-bold font-mono " + (diff > 0 ? "text-emerald-400" : diff < 0 ? "text-amber-400" : "text-slate-400"),
                      children: [diff >= 0 ? "+" + diff.toLocaleString() : diff.toLocaleString(), " km"]
                    })
                  ]
                })
              ]
            }),
            (0,k.jsxs)("div", {
              className: "space-y-1.5",
              children: [
                (0,k.jsx)("label", { className: "text-xs font-bold text-slate-300", children: "Nuevo Kilometraje (km):" }),
                (0,k.jsx)("input", {
                  type: "number",
                  step: "1",
                  min: "0",
                  value: newKm,
                  onChange: e => setNewKm(e.target.value),
                  required: true,
                  className: "w-full h-12 bg-slate-950 border border-blue-500/60 rounded-xl px-3.5 text-lg font-mono font-bold text-white focus:outline-none focus:border-blue-400 shadow-inner"
                })
              ]
            }),
            (0,k.jsxs)("div", {
              className: "space-y-1.5",
              children: [
                (0,k.jsx)("label", { className: "text-xs font-bold text-slate-300", children: "Motivo del Ajuste / Referencia:" }),
                (0,k.jsx)("input", {
                  type: "text",
                  value: reason,
                  onChange: e => setReason(e.target.value),
                  placeholder: "Ej: Lectura física en tablero, ajuste de tacógrafo, cambio de sensor",
                  className: "w-full h-10 bg-slate-950 border border-slate-700 rounded-xl px-3 text-xs text-white focus:outline-none focus:border-blue-500"
                })
              ]
            }),
            savedSuccess && (0,k.jsx)("div", {
              className: "p-3 bg-emerald-950/80 border border-emerald-600/50 rounded-xl text-emerald-300 text-xs font-bold flex items-center gap-2",
              children: [(0,k.jsx)("span", { children: "✓" }), savedSuccess]
            }),
            (0,k.jsxs)("div", {
              className: "flex items-center justify-end gap-3 pt-2",
              children: [
                (0,k.jsx)("button", {
                  type: "button",
                  onClick: onClose,
                  className: "px-4 py-2.5 rounded-xl text-xs font-bold text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer",
                  children: "Cancelar"
                }),
                (0,k.jsxs)("button", {
                  type: "submit",
                  className: "px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-blue-600 hover:bg-blue-500 shadow-lg shadow-blue-600/30 transition-all active:scale-95 flex items-center gap-2 cursor-pointer",
                  children: [
                    (0,k.jsx)(SafeCheckIcon, { className: "w-4 h-4" }),
                    (0,k.jsx)("span", { children: "Guardar Odómetro" })
                  ]
                })
              ]
            })
          ]
        })
      ]
    })
  });
};

// ==================== FUEL RECORD MODAL ====================
var FuelRecordModal = ({ isOpen, onClose, currentVehicle }) => {
  let { vehicles, addFuelLog, activeDriver } = M();
  let defaultVeh = currentVehicle || vehicles[0];
  let [vehId, setVehId] = (0,_.useState)(defaultVeh?.id || "veh-01");
  let veh = vehicles.find(v => v.id === vehId) || defaultVeh;

  let [liters, setLiters] = (0,_.useState)("40.0");
  let [costMxn, setCostMxn] = (0,_.useState)("950.00");
  let [gasStation, setGasStation] = (0,_.useState)("Pemex Gasolinera 4410");
  let [odometerKm, setOdometerKm] = (0,_.useState)(veh?.currentOdometerKm || 142418);
  let [fuelLevelPct, setFuelLevelPct] = (0,_.useState)(100);
  let [ticketFolio, setTicketFolio] = (0,_.useState)("");
  let [notes, setNotes] = (0,_.useState)("Carga completa para recorrido en ruta");
  let [savedSuccess, setSavedSuccess] = (0,_.useState)("");

  (0,_.useEffect)(() => {
    if (veh) {
      setOdometerKm(veh.currentOdometerKm || 142418);
    }
  }, [vehId, isOpen]);

  if (!isOpen) return null;

  let numLiters = Number(liters) || 0;
  let numCost = Number(costMxn) || 0;
  let pricePerLiter = numLiters > 0 ? (numCost / numLiters).toFixed(2) : "0.00";

  let handleSubmit = (e) => {
    e.preventDefault();
    if (numLiters <= 0 || numCost <= 0) {
      alert("Por favor ingresa litros y costo mayores a cero.");
      return;
    }
    let logData = {
      vehicleId: veh.id,
      vehiclePlate: veh.plate,
      vehicleModel: veh.model,
      driverName: activeDriver?.name || "Chofer de Ruta",
      liters: numLiters,
      costMxn: numCost,
      pricePerLiter: Number(pricePerLiter),
      fuelType: veh.fuelType || "Magna",
      gasStation: gasStation.trim() || "Estación de Servicio",
      odometerKm: Number(odometerKm) || veh.currentOdometerKm,
      ticketFolio: ticketFolio.trim() || ("TK-" + Math.floor(10000 + Math.random() * 90000)),
      fuelLevelPct: Number(fuelLevelPct),
      notes: notes.trim()
    };
    addFuelLog(logData);
    setSavedSuccess("¡Carga de " + numLiters + " L registrada con éxito!");
    setTimeout(() => {
      setSavedSuccess("");
      onClose();
    }, 1100);
  };

  return (0,k.jsx)("div", {
    className: "fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm animate-fadeIn",
    children: (0,k.jsxs)("div", {
      className: "bg-slate-900 border border-amber-500/40 rounded-3xl p-5 sm:p-6 max-w-lg w-full shadow-2xl relative space-y-4 text-slate-100 max-h-[92vh] overflow-y-auto",
      children: [
        (0,k.jsxs)("div", {
          className: "flex items-center justify-between border-b border-slate-800 pb-3",
          children: [
            (0,k.jsxs)("div", {
              className: "flex items-center gap-3",
              children: [
                (0,k.jsx)("div", {
                  className: "w-10 h-10 rounded-2xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400 font-bold",
                  children: (0,k.jsx)(SafeGasIcon, { className: "w-5 h-5 text-amber-400" })
                }),
                (0,k.jsxs)("div", {
                  children: [
                    (0,k.jsx)("h3", { className: "text-base font-bold text-white", children: "Registrar Carga de Gasolina" }),
                    (0,k.jsx)("p", { className: "text-xs text-slate-400", children: "Bitácora de combustible y actualización de odómetro" })
                  ]
                })
              ]
            }),
            (0,k.jsx)("button", {
              onClick: onClose,
              className: "text-slate-400 hover:text-white p-2 rounded-xl hover:bg-slate-800 transition-colors cursor-pointer",
              children: "✕"
            })
          ]
        }),
        (0,k.jsxs)("form", {
          onSubmit: handleSubmit,
          className: "space-y-3.5",
          children: [
            (0,k.jsxs)("div", {
              className: "space-y-1",
              children: [
                (0,k.jsx)("label", { className: "text-xs font-bold text-slate-300", children: "Unidad cargada:" }),
                (0,k.jsx)("select", {
                  value: vehId,
                  onChange: e => setVehId(e.target.value),
                  className: "w-full h-10 bg-slate-950 border border-slate-700 rounded-xl px-3 text-xs text-white focus:outline-none focus:border-amber-500 font-mono cursor-pointer",
                  children: vehicles.map(v => (0,k.jsxs)("option", {
                    value: v.id,
                    children: [v.plate, " — ", v.model, " (", v.fuelType, ")"]
                  }, v.id))
                })
              ]
            }),
            (0,k.jsxs)("div", {
              className: "grid grid-cols-2 gap-3",
              children: [
                (0,k.jsxs)("div", {
                  className: "space-y-1",
                  children: [
                    (0,k.jsx)("label", { className: "text-xs font-bold text-slate-300", children: "Litros cargados (L):" }),
                    (0,k.jsx)("input", {
                      type: "number",
                      step: "0.1",
                      min: "1",
                      max: "500",
                      value: liters,
                      onChange: e => setLiters(e.target.value),
                      required: true,
                      className: "w-full h-11 bg-slate-950 border border-slate-700 rounded-xl px-3 text-base font-bold font-mono text-white focus:outline-none focus:border-amber-400"
                    })
                  ]
                }),
                (0,k.jsxs)("div", {
                  className: "space-y-1",
                  children: [
                    (0,k.jsx)("label", { className: "text-xs font-bold text-slate-300", children: "Total pagado ($ MXN):" }),
                    (0,k.jsx)("input", {
                      type: "number",
                      step: "0.5",
                      min: "1",
                      value: costMxn,
                      onChange: e => setCostMxn(e.target.value),
                      required: true,
                      className: "w-full h-11 bg-slate-950 border border-slate-700 rounded-xl px-3 text-base font-bold font-mono text-emerald-400 focus:outline-none focus:border-amber-400"
                    })
                  ]
                })
              ]
            }),
            (0,k.jsxs)("div", {
              className: "p-2.5 bg-slate-950/80 rounded-xl border border-slate-800 flex items-center justify-between text-xs",
              children: [
                (0,k.jsx)("span", { className: "text-slate-400", children: "Precio calculado por Litro:" }),
                (0,k.jsxs)("span", { className: "font-mono font-bold text-amber-300", children: ["$", pricePerLiter, " MXN/L"] })
              ]
            }),
            (0,k.jsxs)("div", {
              className: "grid grid-cols-1 sm:grid-cols-2 gap-3",
              children: [
                (0,k.jsxs)("div", {
                  className: "space-y-1",
                  children: [
                    (0,k.jsx)("label", { className: "text-xs font-bold text-slate-300", children: "Gasolinera / Estación:" }),
                    (0,k.jsx)("input", {
                      type: "text",
                      value: gasStation,
                      onChange: e => setGasStation(e.target.value),
                      required: true,
                      placeholder: "Ej: Pemex 4410, BP Periférico...",
                      className: "w-full h-10 bg-slate-950 border border-slate-700 rounded-xl px-3 text-xs text-white focus:outline-none focus:border-amber-500"
                    })
                  ]
                }),
                (0,k.jsxs)("div", {
                  className: "space-y-1",
                  children: [
                    (0,k.jsx)("label", { className: "text-xs font-bold text-slate-300", children: "Odómetro al cargar (km):" }),
                    (0,k.jsx)("input", {
                      type: "number",
                      value: odometerKm,
                      onChange: e => setOdometerKm(e.target.value),
                      required: true,
                      className: "w-full h-10 bg-slate-950 border border-slate-700 rounded-xl px-3 text-xs font-mono font-bold text-white focus:outline-none focus:border-amber-500"
                    })
                  ]
                })
              ]
            }),
            (0,k.jsxs)("div", {
              className: "grid grid-cols-1 sm:grid-cols-2 gap-3",
              children: [
                (0,k.jsxs)("div", {
                  className: "space-y-1",
                  children: [
                    (0,k.jsx)("label", { className: "text-xs font-bold text-slate-300", children: "Nivel de tanque resultante:" }),
                    (0,k.jsxs)("select", {
                      value: fuelLevelPct,
                      onChange: e => setFuelLevelPct(Number(e.target.value)),
                      className: "w-full h-10 bg-slate-950 border border-slate-700 rounded-xl px-3 text-xs text-white focus:outline-none focus:border-amber-500 cursor-pointer",
                      children: [
                        (0,k.jsx)("option", { value: 100, children: "100% (Tanque Lleno)" }),
                        (0,k.jsx)("option", { value: 75, children: "75% (3/4 Tanque)" }),
                        (0,k.jsx)("option", { value: 50, children: "50% (Medio Tanque)" }),
                        (0,k.jsx)("option", { value: 25, children: "25% (1/4 Tanque)" })
                      ]
                    })
                  ]
                }),
                (0,k.jsxs)("div", {
                  className: "space-y-1",
                  children: [
                    (0,k.jsx)("label", { className: "text-xs font-bold text-slate-300", children: "No. Folio Ticket (opcional):" }),
                    (0,k.jsx)("input", {
                      type: "text",
                      value: ticketFolio,
                      onChange: e => setTicketFolio(e.target.value),
                      placeholder: "Ej: TK-84910",
                      className: "w-full h-10 bg-slate-950 border border-slate-700 rounded-xl px-3 text-xs text-white focus:outline-none focus:border-amber-500 font-mono"
                    })
                  ]
                })
              ]
            }),
            (0,k.jsxs)("div", {
              className: "space-y-1",
              children: [
                (0,k.jsx)("label", { className: "text-xs font-bold text-slate-300", children: "Notas / Observaciones:" }),
                (0,k.jsx)("input", {
                  type: "text",
                  value: notes,
                  onChange: e => setNotes(e.target.value),
                  placeholder: "Ej: Carga con tarjeta de combustible corporativa",
                  className: "w-full h-10 bg-slate-950 border border-slate-700 rounded-xl px-3 text-xs text-white focus:outline-none focus:border-amber-500"
                })
              ]
            }),
            savedSuccess && (0,k.jsx)("div", {
              className: "p-3 bg-emerald-950/80 border border-emerald-600/50 rounded-xl text-emerald-300 text-xs font-bold flex items-center gap-2",
              children: [(0,k.jsx)("span", { children: "✓" }), savedSuccess]
            }),
            (0,k.jsxs)("div", {
              className: "flex items-center justify-end gap-3 pt-2",
              children: [
                (0,k.jsx)("button", {
                  type: "button",
                  onClick: onClose,
                  className: "px-4 py-2.5 rounded-xl text-xs font-bold text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer",
                  children: "Cancelar"
                }),
                (0,k.jsxs)("button", {
                  type: "submit",
                  className: "px-5 py-2.5 rounded-xl text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 shadow-lg shadow-amber-400/20 transition-all active:scale-95 flex items-center gap-2 cursor-pointer",
                  children: [
                    (0,k.jsx)(SafeGasIcon, { className: "w-4 h-4 text-slate-950" }),
                    (0,k.jsx)("span", { children: "Guardar Carga de Gasolina" })
                  ]
                })
              ]
            })
          ]
        })
      ]
    })
  });
};

// ==================== CHECKLISTS SUMMARY TAB ====================
var ChecklistsSummaryTab = () => {
  let { vehicles, checkins = [], fuelLogs = [] } = M();
  let [warehouseChecklists, setWarehouseChecklists] = (0,_.useState)(() => {
    try {
      let saved = localStorage.getItem("logistix_warehouse_checklists");
      if (saved) return JSON.parse(saved);
    } catch {}
    return [
      {
        id: "chk-demo-01",
        timestamp: "Hoy, 08:15",
        movement: "Entrada Almacén",
        vehiclePlate: "58-AC-3K",
        vehicleModel: "Camioneta Chevrolet Silverado",
        driverName: "Armando Chofer de Flota",
        operatorName: "Roberto Almacenista",
        sealNumber: "SEAL-98421",
        odometer: 142418,
        fuelLevel: 85,
        assignedRamp: "Rampa 2",
        assignedRack: "Rack A-02",
        status: "APROBADO",
        items: { sellosOk: true, llantasOk: true, fluidosOk: true, lucesOk: true, limpiezaOk: true, extintorOk: true },
        notes: "Sello intacto. Carga en tarimas sin daño aparente."
      },
      {
        id: "chk-demo-02",
        timestamp: "Hoy, 09:40",
        movement: "Despacho Salida",
        vehiclePlate: "LF-892-A",
        vehicleModel: "Camión Hino 500",
        driverName: "Carlos Méndez Chofer",
        operatorName: "Roberto Almacenista",
        sealNumber: "SEAL-98435",
        odometer: 89450,
        fuelLevel: 100,
        assignedRamp: "Rampa 4",
        assignedRack: "Rack B-05",
        status: "APROBADO",
        items: { sellosOk: true, llantasOk: true, fluidosOk: true, lucesOk: true, limpiezaOk: true, extintorOk: true },
        notes: "Salida a ruta foránea con 12 paradas programadas."
      }
    ];
  });

  // Re-read on mount to catch fresh operator checklists
  (0,_.useEffect)(() => {
    try {
      let saved = localStorage.getItem("logistix_warehouse_checklists");
      if (saved) setWarehouseChecklists(JSON.parse(saved));
    } catch {}
  }, []);

  let [filterPlate, setFilterPlate] = (0,_.useState)("all");
  let [filterStatus, setFilterStatus] = (0,_.useState)("all");
  let [filterType, setFilterType] = (0,_.useState)("all");
  let [searchTerm, setSearchTerm] = (0,_.useState)("");
  let [odoModalOpen, setOdoModalOpen] = (0,_.useState)(false);
  let [selectedOdoVehId, setSelectedOdoVehId] = (0,_.useState)("veh-01");

  // Merge warehouse checklists and driver pre-trip checkins
  let unifiedChecklists = [
    ...warehouseChecklists.map(c => ({
      ...c,
      source: "almacen",
      displayType: c.movement || "Recepción Almacén"
    })),
    ...checkins.map(chk => ({
      id: "chk-drv-" + chk.id,
      timestamp: chk.date || "Hoy",
      movement: "Pre-viaje Conductor",
      displayType: "Pre-viaje Conductor",
      source: "chofer",
      vehiclePlate: vehicles.find(v => v.id === chk.vehicleId)?.plate || "58-AC-3K",
      vehicleModel: vehicles.find(v => v.id === chk.vehicleId)?.model || "Unidad de Flota",
      driverName: chk.driverId || "Conductor en Ruta",
      operatorName: "Inspección Móvil",
      sealNumber: "N/A (Ruta)",
      odometer: chk.initialOdometer || 142400,
      fuelLevel: 90,
      assignedRamp: "Patio Operativo",
      assignedRack: "N/A",
      status: "APROBADO",
      items: {
        sellosOk: true,
        llantasOk: chk.checklist?.tiresOk !== false,
        fluidosOk: chk.checklist?.oilLevelOk !== false,
        lucesOk: chk.checklist?.lightsOk !== false,
        limpiezaOk: true,
        extintorOk: chk.checklist?.brakesOk !== false
      },
      notes: chk.notes || "Check list pre-operativo de arranque de turno"
    }))
  ];

  let filtered = unifiedChecklists.filter(chk => {
    if (filterPlate !== "all" && chk.vehiclePlate !== filterPlate) return false;
    if (filterStatus !== "all" && chk.status !== filterStatus) return false;
    if (filterType === "almacen" && chk.source !== "almacen") return false;
    if (filterType === "chofer" && chk.source !== "chofer") return false;
    if (searchTerm) {
      let term = searchTerm.toLowerCase();
      let matchPlate = (chk.vehiclePlate || "").toLowerCase().includes(term);
      let matchDriver = (chk.driverName || "").toLowerCase().includes(term);
      let matchSeal = (chk.sealNumber || "").toLowerCase().includes(term);
      let matchNotes = (chk.notes || "").toLowerCase().includes(term);
      if (!matchPlate && !matchDriver && !matchSeal && !matchNotes) return false;
    }
    return true;
  });

  let totalCount = unifiedChecklists.length;
  let approvedCount = unifiedChecklists.filter(c => c.status === "APROBADO").length;
  let obsCount = unifiedChecklists.filter(c => c.status !== "APROBADO").length;
  let sealsCount = unifiedChecklists.filter(c => c.sealNumber && c.sealNumber !== "N/A (Ruta)").length;

  let exportChecklistsCsv = () => {
    let headers = ["ID", "Fecha_Hora", "Tipo_Inspeccion", "Placas", "Modelo", "Conductor", "Operador", "Sello", "Odometro_Km", "Nivel_Gasolina", "Rampa", "Rack", "Estatus", "Notas"];
    let rows = unifiedChecklists.map(c => [
      c.id,
      '"' + (c.timestamp || "") + '"',
      '"' + (c.displayType || "") + '"',
      '"' + (c.vehiclePlate || "") + '"',
      '"' + (c.vehicleModel || "") + '"',
      '"' + (c.driverName || "") + '"',
      '"' + (c.operatorName || "") + '"',
      '"' + (c.sealNumber || "") + '"',
      c.odometer || 0,
      (c.fuelLevel || 0) + "%",
      '"' + (c.assignedRamp || "") + '"',
      '"' + (c.assignedRack || "") + '"',
      '"' + (c.status || "") + '"',
      '"' + (c.notes || "").replace(/"/g, '""') + '"'
    ]);
    let csvContent = [headers.join(","), ...rows.map(r => r.join(","))].join("\\n");
    let blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    let link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "Reporte_Checklists_Flota_" + new Date().toISOString().split("T")[0] + ".csv";
    link.click();
  };

  return (0,k.jsxs)("div", {
    className: "space-y-6",
    children: [
      // Header with Action Buttons
      (0,k.jsxs)("div", {
        className: "flex flex-wrap items-center justify-between gap-4 bg-slate-900 border border-slate-800 p-5 rounded-3xl shadow-xl",
        children: [
          (0,k.jsxs)("div", {
            className: "space-y-1",
            children: [
              (0,k.jsxs)("h2", {
                className: "text-xl font-bold text-white flex items-center gap-2",
                children: [
                  (0,k.jsx)(SafeCheckIcon, { className: "w-6 h-6 text-emerald-400" }),
                  (0,k.jsx)("span", { children: "Resumen Maestro de Check Lists" })
                ]
              }),
              (0,k.jsx)("p", {
                className: "text-xs text-slate-400",
                children: "Auditoría de inspecciones vehiculares, sellos de seguridad, rampas de almacenaje y verificación de odómetros"
              })
            ]
          }),
          (0,k.jsxs)("div", {
            className: "flex flex-wrap items-center gap-2.5",
            children: [
              (0,k.jsxs)("button", {
                type: "button",
                onClick: () => { setSelectedOdoVehId("veh-01"); setOdoModalOpen(true); },
                className: "px-3.5 py-2 bg-blue-600/90 hover:bg-blue-600 text-xs font-bold text-white rounded-xl flex items-center gap-2 shadow transition-all active:scale-95 cursor-pointer",
                children: [
                  (0,k.jsx)(SafeGaugeIcon, { className: "w-4 h-4 text-blue-200" }),
                  (0,k.jsx)("span", { children: "Modificar Odómetros" })
                ]
              }),
              (0,k.jsxs)("button", {
                type: "button",
                onClick: exportChecklistsCsv,
                className: "px-3.5 py-2 bg-emerald-600/90 hover:bg-emerald-600 text-xs font-bold text-white rounded-xl flex items-center gap-2 shadow transition-all active:scale-95 cursor-pointer",
                children: [
                  (0,k.jsx)(me, { className: "w-4 h-4 text-emerald-200" }),
                  (0,k.jsx)("span", { children: "Exportar CSV" })
                ]
              })
            ]
          })
        ]
      }),

      // KPI Metric Cards
      (0,k.jsxs)("div", {
        className: "grid grid-cols-2 sm:grid-cols-4 gap-4",
        children: [
          (0,k.jsxs)("div", {
            className: "bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-lg",
            children: [
              (0,k.jsx)("span", { className: "text-xs font-medium text-slate-400", children: "Total Check Lists" }),
              (0,k.jsxs)("div", { className: "text-2xl font-bold font-telemetry text-white mt-1", children: [totalCount, " ", (0,k.jsx)("span", { className: "text-xs font-normal text-slate-400", children: "inspecciones" })] })
            ]
          }),
          (0,k.jsxs)("div", {
            className: "bg-slate-900 border border-emerald-500/30 rounded-2xl p-4 shadow-lg",
            children: [
              (0,k.jsx)("span", { className: "text-xs font-medium text-emerald-400", children: "Aprobados / Conformes" }),
              (0,k.jsxs)("div", { className: "text-2xl font-bold font-telemetry text-emerald-400 mt-1", children: [approvedCount, " ", (0,k.jsx)("span", { className: "text-xs font-normal text-emerald-500/80", children: "100% OK" })] })
            ]
          }),
          (0,k.jsxs)("div", {
            className: "bg-slate-900 border border-amber-500/30 rounded-2xl p-4 shadow-lg",
            children: [
              (0,k.jsx)("span", { className: "text-xs font-medium text-amber-400", children: "Con Observaciones" }),
              (0,k.jsxs)("div", { className: "text-2xl font-bold font-telemetry text-amber-400 mt-1", children: [obsCount, " ", (0,k.jsx)("span", { className: "text-xs font-normal text-amber-500/80", children: "pendientes" })] })
            ]
          }),
          (0,k.jsxs)("div", {
            className: "bg-slate-900 border border-blue-500/30 rounded-2xl p-4 shadow-lg",
            children: [
              (0,k.jsx)("span", { className: "text-xs font-medium text-blue-400", children: "Sellos Auditados" }),
              (0,k.jsxs)("div", { className: "text-2xl font-bold font-telemetry text-blue-400 mt-1", children: [sealsCount, " ", (0,k.jsx)("span", { className: "text-xs font-normal text-blue-500/80", children: "candados" })] })
            ]
          })
        ]
      }),

      // Filters and Search Bar
      (0,k.jsxs)("div", {
        className: "bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 shadow",
        children: [
          (0,k.jsxs)("div", {
            className: "flex flex-wrap items-center gap-2 w-full sm:w-auto",
            children: [
              (0,k.jsx)("input", {
                type: "text",
                placeholder: "Buscar por placas, chofer, sello...",
                value: searchTerm,
                onChange: e => setSearchTerm(e.target.value),
                className: "h-9 bg-slate-950 border border-slate-700 rounded-xl px-3 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 w-full sm:w-60"
              }),
              (0,k.jsxs)("select", {
                value: filterPlate,
                onChange: e => setFilterPlate(e.target.value),
                className: "h-9 bg-slate-950 border border-slate-700 rounded-xl px-2.5 text-xs text-white focus:outline-none focus:border-blue-500 font-mono cursor-pointer",
                children: [
                  (0,k.jsx)("option", { value: "all", children: "Todas las unidades" }),
                  vehicles.map(v => (0,k.jsx)("option", { value: v.plate, children: v.plate + " (" + v.model.slice(0, 20) + "...)" }, v.id))
                ]
              }),
              (0,k.jsxs)("select", {
                value: filterType,
                onChange: e => setFilterType(e.target.value),
                className: "h-9 bg-slate-950 border border-slate-700 rounded-xl px-2.5 text-xs text-white focus:outline-none focus:border-blue-500 cursor-pointer",
                children: [
                  (0,k.jsx)("option", { value: "all", children: "Todos los tipos" }),
                  (0,k.jsx)("option", { value: "almacen", children: "Recepción / Almacén" }),
                  (0,k.jsx)("option", { value: "chofer", children: "Pre-viaje Conductor" })
                ]
              }),
              (0,k.jsxs)("select", {
                value: filterStatus,
                onChange: e => setFilterStatus(e.target.value),
                className: "h-9 bg-slate-950 border border-slate-700 rounded-xl px-2.5 text-xs text-white focus:outline-none focus:border-blue-500 cursor-pointer",
                children: [
                  (0,k.jsx)("option", { value: "all", children: "Todos los estatus" }),
                  (0,k.jsx)("option", { value: "APROBADO", children: "Solo Aprobados" }),
                  (0,k.jsx)("option", { value: "OBSERVADO", children: "Con Observaciones" })
                ]
              })
            ]
          }),
          (0,k.jsxs)("div", {
            className: "text-xs text-slate-400 font-medium",
            children: ["Mostrando ", (0,k.jsx)("strong", { className: "text-white", children: filtered.length }), " de ", totalCount, " registros"]
          })
        ]
      }),

      // Interactive Checklist Cards & Detailed Table
      (0,k.jsx)("div", {
        className: "space-y-3",
        children: filtered.length === 0 ? (
          (0,k.jsxs)("div", {
            className: "p-8 text-center bg-slate-900 border border-slate-800 rounded-3xl space-y-2 text-slate-400",
            children: [
              (0,k.jsx)("span", { className: "text-3xl", children: "🔍" }),
              (0,k.jsx)("p", { className: "text-sm", children: "No se encontraron check lists con los filtros seleccionados." })
            ]
          })
        ) : (
          filtered.map(chk => (
            (0,k.jsxs)("div", {
              key: chk.id,
              className: "bg-slate-900 border border-slate-800 hover:border-slate-700 rounded-3xl p-5 shadow-lg space-y-4 transition-all",
              children: [
                // Top row: Movement, Unit, Status, and Action
                (0,k.jsxs)("div", {
                  className: "flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3",
                  children: [
                    (0,k.jsxs)("div", {
                      className: "flex flex-wrap items-center gap-2",
                      children: [
                        (0,k.jsx)("span", {
                          className: "px-2.5 py-0.5 rounded-full text-[11px] font-bold " + (chk.source === "almacen" ? "bg-blue-950 text-blue-300 border border-blue-800" : "bg-purple-950 text-purple-300 border border-purple-800"),
                          children: chk.displayType
                        }),
                        (0,k.jsx)("span", {
                          className: "px-2 py-0.5 rounded-md text-xs font-mono font-bold bg-slate-800 text-white border border-slate-700",
                          children: chk.vehiclePlate
                        }),
                        (0,k.jsx)("span", {
                          className: "text-xs text-slate-300 truncate max-w-[200px]",
                          children: chk.vehicleModel
                        })
                      ]
                    }),
                    (0,k.jsxs)("div", {
                      className: "flex items-center gap-2",
                      children: [
                        (0,k.jsx)("span", {
                          className: "px-2.5 py-0.5 rounded-full text-[11px] font-bold " + (chk.status === "APROBADO" ? "bg-emerald-950 text-emerald-300 border border-emerald-800" : "bg-amber-950 text-amber-300 border border-amber-800"),
                          children: chk.status
                        }),
                        (0,k.jsxs)("button", {
                          type: "button",
                          onClick: () => {
                            let found = vehicles.find(v => v.plate === chk.vehiclePlate);
                            setSelectedOdoVehId(found?.id || "veh-01");
                            setOdoModalOpen(true);
                          },
                          className: "px-2 py-1 rounded-lg text-[10px] font-bold text-blue-400 hover:text-blue-300 bg-blue-950/60 border border-blue-500/30 flex items-center gap-1 cursor-pointer",
                          title: "Ajustar odómetro de esta unidad",
                          children: [
                            (0,k.jsx)(SafeEditIcon, { className: "w-3 h-3 text-blue-400" }),
                            (0,k.jsx)("span", { children: "Ajustar Odómetro" })
                          ]
                        })
                      ]
                    })
                  ]
                }),

                // Middle: Key Inspection Data Grid
                (0,k.jsxs)("div", {
                  className: "grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs",
                  children: [
                    (0,k.jsxs)("div", {
                      className: "p-2.5 bg-slate-950/80 rounded-xl border border-slate-800/80",
                      children: [
                        (0,k.jsx)("span", { className: "text-[10px] text-slate-400 block", children: "Fecha & Hora:" }),
                        (0,k.jsx)("span", { className: "font-medium text-slate-200", children: chk.timestamp })
                      ]
                    }),
                    (0,k.jsxs)("div", {
                      className: "p-2.5 bg-slate-950/80 rounded-xl border border-slate-800/80",
                      children: [
                        (0,k.jsx)("span", { className: "text-[10px] text-slate-400 block", children: "Odómetro Validado:" }),
                        (0,k.jsxs)("span", { className: "font-mono font-bold text-emerald-400", children: [(chk.odometer || 0).toLocaleString(), " km"] })
                      ]
                    }),
                    (0,k.jsxs)("div", {
                      className: "p-2.5 bg-slate-950/80 rounded-xl border border-slate-800/80",
                      children: [
                        (0,k.jsx)("span", { className: "text-[10px] text-slate-400 block", children: "Sello de Seguridad:" }),
                        (0,k.jsx)("span", { className: "font-mono font-bold text-blue-300", children: chk.sealNumber || "N/A" })
                      ]
                    }),
                    (0,k.jsxs)("div", {
                      className: "p-2.5 bg-slate-950/80 rounded-xl border border-slate-800/80",
                      children: [
                        (0,k.jsx)("span", { className: "text-[10px] text-slate-400 block", children: "Rampa & Rack:" }),
                        (0,k.jsxs)("span", { className: "font-bold text-amber-300", children: [chk.assignedRamp || "S/R", " · ", chk.assignedRack || "S/R"] })
                      ]
                    })
                  ]
                }),

                // Inspected Checklist Points Badges
                (0,k.jsxs)("div", {
                  className: "space-y-1.5",
                  children: [
                    (0,k.jsx)("span", { className: "text-[10px] uppercase tracking-wider font-bold text-slate-400", children: "Puntos Verificados de Inspección:" }),
                    (0,k.jsxs)("div", {
                      className: "flex flex-wrap gap-1.5 text-[11px]",
                      children: [
                        (0,k.jsx)("span", { className: "px-2 py-0.5 rounded-md font-medium " + (chk.items?.sellosOk ? "bg-emerald-950/80 text-emerald-300 border border-emerald-800/60" : "bg-red-950 text-red-300 border border-red-800"), children: "🔒 Sello Intacto" }),
                        (0,k.jsx)("span", { className: "px-2 py-0.5 rounded-md font-medium " + (chk.items?.llantasOk ? "bg-emerald-950/80 text-emerald-300 border border-emerald-800/60" : "bg-red-950 text-red-300 border border-red-800"), children: "🔘 Neumáticos OK" }),
                        (0,k.jsx)("span", { className: "px-2 py-0.5 rounded-md font-medium " + (chk.items?.fluidosOk ? "bg-emerald-950/80 text-emerald-300 border border-emerald-800/60" : "bg-red-950 text-red-300 border border-red-800"), children: "🛢️ Aceite & Fluidos OK" }),
                        (0,k.jsx)("span", { className: "px-2 py-0.5 rounded-md font-medium " + (chk.items?.lucesOk ? "bg-emerald-950/80 text-emerald-300 border border-emerald-800/60" : "bg-red-950 text-red-300 border border-red-800"), children: "💡 Luces OK" }),
                        (0,k.jsx)("span", { className: "px-2 py-0.5 rounded-md font-medium " + (chk.items?.limpiezaOk ? "bg-emerald-950/80 text-emerald-300 border border-emerald-800/60" : "bg-red-950 text-red-300 border border-red-800"), children: "🧹 Caja Limpia" }),
                        (0,k.jsx)("span", { className: "px-2 py-0.5 rounded-md font-medium " + (chk.items?.extintorOk ? "bg-emerald-950/80 text-emerald-300 border border-emerald-800/60" : "bg-red-950 text-red-300 border border-red-800"), children: "🧯 Frenos & Seguridad OK" })
                      ]
                    })
                  ]
                }),

                // Sign-off, Notes & Driver/Operator
                (0,k.jsxs)("div", {
                  className: "flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/80 text-xs text-slate-400",
                  children: [
                    (0,k.jsxs)("div", {
                      className: "flex flex-wrap items-center gap-3",
                      children: [
                        (0,k.jsxs)("span", { children: [(0,k.jsx)("strong", { className: "text-slate-300", children: "Conductor: " }), chk.driverName] }),
                        (0,k.jsxs)("span", { children: [(0,k.jsx)("strong", { className: "text-slate-300", children: "Operador/Inspector: " }), chk.operatorName] })
                      ]
                    }),
                    chk.notes && (0,k.jsxs)("div", {
                      className: "text-[11px] italic text-slate-300 bg-slate-950/60 px-3 py-1 rounded-xl border border-slate-800",
                      children: ['"', chk.notes, '"']
                    })
                  ]
                })
              ]
            })
          ))
        )
      }),

      // Modal for odometer editing from within the checklist tab
      (0,k.jsx)(EditOdometerModal, {
        isOpen: odoModalOpen,
        onClose: () => setOdoModalOpen(false),
        initialVehicleId: selectedOdoVehId
      })
    ]
  });
};
`;

// Insert newComponents right before `function Vu(){`
const vuTarget = "function Vu(){";
if (!code.includes(vuTarget)) {
  console.error("Could not find function Vu(){ in code");
  process.exit(1);
}
code = code.replace(vuTarget, newComponents + "\n" + vuTarget);
console.log("Inserted icons and components before Vu().");

// 2. Add the admin_checklists tab in Ru:
// Find the button in Ru for Scoreboard or Alerts, and add the Resumen Check Lists button right next to it:
const tabTarget = `(0,k.jsxs)(\`button\`,{onClick:()=>t(\`admin_alerts\`)`;
const checklistTabButton = `(0,k.jsxs)("button",{onClick:()=>t("admin_checklists"),className:"min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-2 transition-colors " + (e==="admin_checklists"?"bg-blue-600 text-white shadow":"text-slate-300 hover:text-white hover:bg-slate-800"),children:[(0,k.jsx)(SafeCheckIcon,{className:"w-4 h-4 text-emerald-400"}),(0,k.jsx)("span",{children:"Resumen Check Lists"})]}),` + tabTarget;

if (!code.includes(tabTarget)) {
  console.error("Could not find admin_alerts tab button in Ru");
  process.exit(1);
}
code = code.replace(tabTarget, checklistTabButton);
console.log("Added admin_checklists tab button in Ru.");

// Also in Ru, render ChecklistsSummaryTab when e === 'admin_checklists':
const renderTarget = `e===\`admin_alerts\`&&(0,k.jsx)(Ct,{})`;
const renderChecklists = `e==="admin_checklists"&&(0,k.jsx)(ChecklistsSummaryTab,{}),` + renderTarget;
if (!code.includes(renderTarget)) {
  console.error("Could not find render target for admin_alerts");
  process.exit(1);
}
code = code.replace(renderTarget, renderChecklists);
console.log("Added ChecklistsSummaryTab rendering in Ru.");

// 3. In xt (Mantenimiento & Flota), add state and [✏️ Modificar Odómetro] buttons
// In xt beginning:
const xtStartTarget = `xt=()=>{let{vehicles:e,drivers:t,registerMaintenance:n}=M(),[r,i]=(0,_.useState)(null),[a,o]=(0,_.useState)(\`oil\`),[s,c]=(0,_.useState)(null);`;
const xtStartReplace = `xt=()=>{let{vehicles:e,drivers:t,registerMaintenance:n}=M(),[r,i]=(0,_.useState)(null),[a,o]=(0,_.useState)(\`oil\`),[s,c]=(0,_.useState)(null),[odoVehId,setOdoVehId]=(0,_.useState)(null);`;

if (!code.includes(xtStartTarget)) {
  console.error("Could not find xtStartTarget");
  process.exit(1);
}
code = code.replace(xtStartTarget, xtStartReplace);
console.log("Added odoVehId state in xt.");

// In xt vehicle card, find where e.currentOdometerKm is rendered and add the edit button:
const xtOdoTarget = `(0,k.jsxs)(\`div\`,{className:\`text-base font-bold font-telemetry text-white\`,children:[e.currentOdometerKm.toLocaleString(),\` \`,(0,k.jsx)(\`span\`,{className:\`text-xs font-normal text-slate-400\`,children:\`km\`})]})`;
const xtOdoReplace = `(0,k.jsxs)("div",{className:"flex items-center justify-between",children:[` +
  xtOdoTarget + `,` +
  `(0,k.jsxs)("button",{type:"button",onClick:()=>setOdoVehId(e.id),className:"text-[11px] font-bold text-blue-400 hover:text-blue-300 bg-blue-950/80 border border-blue-500/40 px-2 py-1 rounded-lg flex items-center gap-1 cursor-pointer transition-colors",children:[(0,k.jsx)(SafeEditIcon,{className:"w-3 h-3 text-blue-400"}),(0,k.jsx)("span",{children:"Modificar"})]})` +
`]})`;

if (!code.includes(xtOdoTarget)) {
  console.error("Could not find xtOdoTarget");
  process.exit(1);
}
code = code.replace(xtOdoTarget, xtOdoReplace);
console.log("Added Modificar button in xt vehicle cards.");

// In xt, render EditOdometerModal at end of xt before closing:
const xtEndTarget = `(0,k.jsx)(wt,{isOpen:!!r,onClose:()=>i(null),vehicle:r,serviceType:a,onSuccess:()=>{c(\`¡Servicio registrado con éxito!\`),setTimeout(()=>c(null),3e3)}})]})};`;
const xtEndReplace = `(0,k.jsx)(wt,{isOpen:!!r,onClose:()=>i(null),vehicle:r,serviceType:a,onSuccess:()=>{c(\`¡Servicio registrado con éxito!\`),setTimeout(()=>c(null),3e3)}}),(0,k.jsx)(EditOdometerModal,{isOpen:!!odoVehId,onClose:()=>setOdoVehId(null),initialVehicleId:odoVehId})]})};`;

if (!code.includes(xtEndTarget)) {
  console.error("Could not find xtEndTarget");
  process.exit(1);
}
code = code.replace(xtEndTarget, xtEndReplace);
console.log("Added EditOdometerModal at end of xt.");

// 4. In yt (Monitoreo & Telemetría), add state and [✏️ Modificar] button next to odometer
const ytStartTarget = `yt=()=>{  let {vehicles:e=[],drivers:t=[],stops:n=[],telemetry:r={},setVehicleStatusManual:i,isSimulationActive:a,setIsSimulationActive:o,reportIncident:s,config:c}=M();  let [p,m]=(0,_.useState)(e[0]?.id||"veh-01");`;
const ytStartReplace = `yt=()=>{  let {vehicles:e=[],drivers:t=[],stops:n=[],telemetry:r={},setVehicleStatusManual:i,isSimulationActive:a,setIsSimulationActive:o,reportIncident:s,config:c}=M();  let [p,m]=(0,_.useState)(e[0]?.id||"veh-01");  let [ytOdoOpen, setYtOdoOpen] = (0,_.useState)(false);`;

if (!code.includes(ytStartTarget)) {
  console.error("Could not find ytStartTarget");
  process.exit(1);
}
code = code.replace(ytStartTarget, ytStartReplace);
console.log("Added ytOdoOpen state in yt.");

// In yt right column where Odómetro is displayed:
const ytOdoTarget = `(0,k.jsx)("span",{className:"text-[11px] text-slate-400 block",children:"Odómetro"}),              (0,k.jsxs)("div",{className:"text-xl font-bold font-telemetry text-slate-200 mt-1",children:[                (0,k.jsx)("span",{children:r.odometerKm?.toLocaleString()||"142,850"}),                (0,k.jsx)("span",{className:"text-xs font-normal text-slate-400 ml-1",children:"km"})              ]})`;
const ytOdoReplace = `(0,k.jsxs)("div",{className:"flex items-center justify-between",children:[` +
  `(0,k.jsx)("span",{className:"text-[11px] text-slate-400 block",children:"Odómetro"}),` +
  `(0,k.jsxs)("button",{type:"button",onClick:()=>setYtOdoOpen(true),className:"text-[10px] font-bold text-blue-400 hover:text-blue-300 bg-blue-950/80 border border-blue-500/40 px-1.5 py-0.5 rounded flex items-center gap-1 cursor-pointer",children:[(0,k.jsx)(SafeEditIcon,{className:"w-2.5 h-2.5 text-blue-400"}),(0,k.jsx)("span",{children:"Modificar"})]})` +
`]}),` +
`(0,k.jsxs)("div",{className:"text-xl font-bold font-telemetry text-slate-200 mt-1",children:[` +
  `(0,k.jsx)("span",{children:r.odometerKm?.toLocaleString()||"142,850"}),` +
  `(0,k.jsx)("span",{className:"text-xs font-normal text-slate-400 ml-1",children:"km"})` +
`]})`;

if (!code.includes(ytOdoTarget)) {
  console.error("Could not find ytOdoTarget");
  process.exit(1);
}
code = code.replace(ytOdoTarget, ytOdoReplace);
console.log("Added Modificar button in yt telemetry odometer.");

// At end of yt, render EditOdometerModal:
const ytEndTarget = `(0,k.jsx)(pt,{isOpen:h,onClose:()=>g(!1),vehiclePlate:v.plate,vehicleModel:v.model})]});};`;
const ytEndReplace = `(0,k.jsx)(pt,{isOpen:h,onClose:()=>g(!1),vehiclePlate:v.plate,vehicleModel:v.model}),(0,k.jsx)(EditOdometerModal,{isOpen:ytOdoOpen,onClose:()=>setYtOdoOpen(false),initialVehicleId:p})]});};`;

if (!code.includes(ytEndTarget)) {
  console.error("Could not find ytEndTarget");
  process.exit(1);
}
code = code.replace(ytEndTarget, ytEndReplace);
console.log("Rendered EditOdometerModal in yt.");

// 5. In gt (Driver Portal), add Gas Fueling Modal and Dedicated Gas Section
// In gt start:
const gtStartTarget = `gt=()=>{let{currentUser:e,activeDriver:tRaw,activeVehicle:nRaw,drivers:r,vehicles:vehList,assignVehicleToDriver:rotUnit,setActiveDriverId:i,stops:a,telemetry:o,hasCheckedInToday:s,checkinBlockError:c,setCheckinBlockError:l,inAppNavStopId:u,setInAppNavStopId:d,startTripToStop:f,markArrivedAtStop:p,toggleEngine:m,reportIncident:h,config:g}=M()`;
const gtStartReplace = `gt=()=>{let{currentUser:e,activeDriver:tRaw,activeVehicle:nRaw,drivers:r,vehicles:vehList,fuelLogs=[],assignVehicleToDriver:rotUnit,setActiveDriverId:i,stops:a,telemetry:o,hasCheckedInToday:s,checkinBlockError:c,setCheckinBlockError:l,inAppNavStopId:u,setInAppNavStopId:d,startTripToStop:f,markArrivedAtStop:p,toggleEngine:m,reportIncident:h,config:g}=M()`;

if (!code.includes(gtStartTarget)) {
  console.error("Could not find gtStartTarget");
  process.exit(1);
}
code = code.replace(gtStartTarget, gtStartReplace);
console.log("Extracted fuelLogs in gt.");

// Add gasModalOpen state in gt:
const gtStateTarget = `let [isDriverGpsBusy, setIsDriverGpsBusy] = (0,_.useState)(false);`;
const gtStateReplace = `let [isDriverGpsBusy, setIsDriverGpsBusy] = (0,_.useState)(false); let [gasModalOpen, setGasModalOpen] = (0,_.useState)(false);`;

if (!code.includes(gtStateTarget)) {
  console.error("Could not find gtStateTarget");
  process.exit(1);
}
code = code.replace(gtStateTarget, gtStateReplace);
console.log("Added gasModalOpen state in gt.");

// In gt trip box, add the button and dedicated gas log card:
const gtTripBoxEndTarget = `// Vehicle selector for THIS trip`;
const gasButtonAndCard = `// Button and Section for Gas Fueling
  (0,k.jsxs)("div",{className:"p-2.5 bg-amber-950/40 border border-amber-500/40 rounded-xl space-y-2",children:[
    (0,k.jsxs)("div",{className:"flex items-center justify-between",children:[
      (0,k.jsxs)("div",{className:"flex items-center gap-1.5",children:[
        (0,k.jsx)(SafeGasIcon,{className:"w-4 h-4 text-amber-400"}),
        (0,k.jsx)("span",{className:"text-xs font-bold text-white",children:"Control de Combustible"})
      ]}),
      (0,k.jsxs)("button",{
        type:"button",
        onClick:()=>setGasModalOpen(true),
        className:"px-3 py-1.5 bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black rounded-lg shadow transition-all active:scale-95 flex items-center gap-1.5 cursor-pointer",
        children:[
          (0,k.jsx)(SafeGasIcon,{className:"w-3.5 h-3.5 text-slate-950"}),
          (0,k.jsx)("span",{children:"⛽ Cargar Gasolina"})
        ]
      })
    ]}),
    (fuelLogs || []).length > 0 && (0,k.jsx)("div",{className:"space-y-1 pt-1",children:
      (fuelLogs || []).slice(0, 2).map(fl => (
        (0,k.jsxs)("div",{key:fl.id,className:"p-1.5 bg-slate-900/90 border border-slate-800 rounded-lg flex items-center justify-between text-[11px]",children:[
          (0,k.jsxs)("div",{className:"flex items-center gap-1.5",children:[
            (0,k.jsxs)("span",{className:"text-amber-400 font-bold font-mono",children:[fl.liters," L"]}),
            (0,k.jsx)("span",{className:"text-slate-400",children:"·"}),
            (0,k.jsx)("span",{className:"text-slate-300 truncate max-w-[120px]",children:fl.gasStation})
          ]}),
          (0,k.jsxs)("span",{className:"font-mono font-bold text-emerald-400",children:["$",Number(fl.costMxn).toLocaleString()," MXN"]})
        ]})
      ))
    })
  ]}),
  ` + gtTripBoxEndTarget;

if (!code.includes(gtTripBoxEndTarget)) {
  console.error("Could not find gtTripBoxEndTarget");
  process.exit(1);
}
code = code.replace(gtTripBoxEndTarget, gasButtonAndCard);
console.log("Added Cargar Gasolina button and card inside gt.");

// At end of gt, render FuelRecordModal:
const gtEndTarget = `(0,k.jsx)(DriverRotationModal,{isOpen:rotModalOpen,onClose:()=>setRotModalOpen(!1)})]});};`;
const gtEndReplace = `(0,k.jsx)(DriverRotationModal,{isOpen:rotModalOpen,onClose:()=>setRotModalOpen(!1)}),(0,k.jsx)(FuelRecordModal,{isOpen:gasModalOpen,onClose:()=>setGasModalOpen(false),currentVehicle:n})]});};`;

if (!code.includes(gtEndTarget)) {
  console.error("Could not find gtEndTarget");
  process.exit(1);
}
code = code.replace(gtEndTarget, gtEndReplace);
console.log("Rendered FuelRecordModal in gt.");

// 6. Validate JavaScript syntax
console.log("Validating syntax with esbuild...");
esbuild.transformSync(code, { loader: 'js' });
console.log("Syntax validation PASSED!");

// 7. Write back to src/app-core.js
fs.writeFileSync('src/app-core.js', code, 'utf8');
console.log("Successfully updated src/app-core.js!");
