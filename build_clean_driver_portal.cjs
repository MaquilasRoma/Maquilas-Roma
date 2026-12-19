const fs = require('fs');
const esbuild = require('esbuild');

let code = fs.readFileSync('src/app-core.js', 'utf8');

// 1. Target fe in Vu
const feTarget = `fe=(0,_.useMemo)(()=>H.some(e=>e.driverId===(ue?.id||c)),[H,c,ue]),`;

const feReplace = `getCheckinStatusForVehicle=(drvId,vehId)=>{
  if(!drvId||!vehId)return{isValid:false,status:"sin_datos",reason:"sin_datos",label:"Sin Datos",hoursRemaining:0,minutesRemaining:0,lastCheckin:null};
  let match=H.find(chk=>chk.driverId===drvId&&chk.vehicleId===vehId);
  if(!match){
    return{isValid:false,status:"sin_inspeccion",reason:"nueva_unidad",label:"Nueva Unidad: Requiere Check-list 360°",hoursRemaining:0,minutesRemaining:0,lastCheckin:null};
  }
  if(match.hasCriticalFailures){
    return{isValid:false,status:"falla_critica",reason:"falla_critica",label:"Bloqueado por Falla Crítica en Inspección",hoursRemaining:0,minutesRemaining:0,lastCheckin:match};
  }
  let checkinTimeMs=0;
  if(match.createdAtMs){
    checkinTimeMs=Number(match.createdAtMs);
  }else if(match.id&&String(match.id).startsWith("chk-")){
    let idNum=Number(String(match.id).replace("chk-",""));
    if(!isNaN(idNum)&&idNum>1600000000000)checkinTimeMs=idNum;
  }
  if(!checkinTimeMs&&match.date){
    let today=new Date().toISOString().split("T")[0];
    if(match.date!==today){
      return{isValid:false,status:"expirado_24h",reason:"expirado_24h",label:"Check-list Diario Vencido (+24 hrs)",hoursRemaining:0,minutesRemaining:0,lastCheckin:match};
    }
    let checkHour=8;
    if(match.timestamp&&match.timestamp.includes(":")){
      checkHour=parseInt(match.timestamp.split(":")[0],10)||8;
    }
    let dt=new Date();
    dt.setHours(checkHour,0,0,0);
    checkinTimeMs=dt.getTime();
  }
  let now=Date.now();
  let elapsedMs=now-(checkinTimeMs||now);
  let TWENTY_FOUR_HOURS_MS=24*60*60*1000;
  if(elapsedMs<0||elapsedMs>TWENTY_FOUR_HOURS_MS){
    return{isValid:false,status:"expirado_24h",reason:"expirado_24h",label:"Check-list Expirado (Pasaron más de 24 horas)",hoursRemaining:0,minutesRemaining:0,lastCheckin:match};
  }
  let remainingMs=TWENTY_FOUR_HOURS_MS-elapsedMs;
  let hours=Math.floor(remainingMs/(3600*1000));
  let minutes=Math.floor((remainingMs%(3600*1000))/(60*1000));
  return{isValid:true,status:"vigente",reason:"vigente",label:\`Check-list Vigente (\${hours}h \${minutes}m restantes)\`,hoursRemaining:hours,minutesRemaining:minutes,lastCheckin:match};
},activeCheckinStatus=(0,_.useMemo)(()=>getCheckinStatusForVehicle(ue?.id||c,de?.id),[H,c,ue,de]),fe=(0,_.useMemo)(()=>activeCheckinStatus.isValid,[activeCheckinStatus]),`;

if (!code.includes(feTarget)) {
  console.error("Could not find feTarget");
  process.exit(1);
}
code = code.replace(feTarget, feReplace);
console.log("1. Replaced fe calculation with 24-hour and vehicle rule.");

// 2. Export getCheckinStatusForVehicle and activeCheckinStatus in A.Provider
const provTarget = `submitCheckin:ve,hasCheckedInToday:fe,checkinBlockError:N,`;
const provReplace = `submitCheckin:ve,hasCheckedInToday:fe,getCheckinStatusForVehicle,activeCheckinStatus,checkinBlockError:N,`;

if (!code.includes(provTarget)) {
  console.error("Could not find provTarget");
  process.exit(1);
}
code = code.replace(provTarget, provReplace);
console.log("2. Exported getCheckinStatusForVehicle and activeCheckinStatus in Provider.");

// 3. Update ve checkin object to store createdAtMs and vehicle details
const veTarget = `a=t.some(e=>e.status===\`fallo\`&&e.defectSeverity===\`critica\`),o={id:\`chk-\${Date.now()}\`,`;
const veReplace = `a=t.some(e=>e.status===\`fallo\`&&e.defectSeverity===\`critica\`),chkNow=Date.now(),o={id:\`chk-\${chkNow}\`,createdAtMs:chkNow,driverName:ue.name,vehiclePlate:de.plate,vehicleModel:de.model,`;

if (!code.includes(veTarget)) {
  console.error("Could not find veTarget");
  process.exit(1);
}
code = code.replace(veTarget, veReplace);
console.log("3. Enhanced checkin object with createdAtMs and vehicle metadata.");

// 4. Update ye checkin block error message
const yeTarget = `¡Actividad Primordial Requerida! Debes realizar el Check-in y la inspección 360° del vehículo antes de iniciar la ruta.`;
const yeReplace = `¡Check-list Requerido! Debes realizar y aprobar la inspección 360° de la unidad \${de?.plate||"asignada"} antes de iniciar la ruta (Vence cada 24 hrs o al cambiar de unidad).`;

if (!code.includes(yeTarget)) {
  console.error("Could not find yeTarget");
  process.exit(1);
}
code = code.replace(yeTarget, yeReplace);
console.log("4. Updated ye error message.");

console.log("Syntax check on Provider changes...");
esbuild.transformSync(code, { loader: 'js' });
console.log("Provider changes syntax valid!");

// Now let us replace gt component!
const startIdx = code.indexOf("gt=()=>{let{currentUser:e");
const endIdx = code.indexOf("]})},_t=", startIdx);

if (startIdx === -1 || endIdx === -1) {
  console.error("Could not find gt start or end");
  process.exit(1);
}

// Read template or construct gt
