// Seeds the sample data shown in the demo video (Premier Transport Group Inc.).
// Run: npm run db:seed   (wipes and reloads all tables)
import { PrismaClient, type PayMethod } from "@prisma/client";
import bcrypt from "bcryptjs";
import { fromZonedTime } from "date-fns-tz";

const db = new PrismaClient();
const TZ = "America/Chicago";
const at = (local: string) => fromZonedTime(local, TZ); // "2026-10-19 01:00"
const day = (d: string) => new Date(`${d}T00:00:00.000Z`); // @db.Date columns

export const DEMO_PASSWORD = "Password123!";

async function wipe() {
  for (const t of [
    "taskReminder", "task", "notification", "checkResolution", "paperCheck", "payLine", "advance", "payPeriod", "ownerShare", "owner",
    "policyUnit", "insurancePolicy", "recurringExpense", "truckPair", "truckEquipment", "loadCharge", "tireRecord", "incident", "fuelImport",
    "timeOffRequest", "letter", "letterTemplate", "hiringSubmission", "hiringForm", "driverApplication", "applicationLink", "teamMember",
  ] as const) await (db[t] as unknown as { deleteMany: () => Promise<unknown> }).deleteMany();
  await db.auditLog.deleteMany();
  await db.settlement.deleteMany();
  await db.payStatement.deleteMany();
  await db.invoice.deleteMany();
  await db.stop.deleteMany();
  await db.load.deleteMany();
  await db.fuelPurchase.deleteMany();
  await db.expense.deleteMany();
  await db.maintenanceRecord.deleteMany();
  await db.document.deleteMany();
  await db.user.deleteMany();
  await db.driver.deleteMany();
  await db.truck.deleteMany();
  await db.trailer.deleteMany();
  await db.dispatcher.deleteMany();
  await db.customer.deleteMany();
  await db.company.deleteMany();
}

async function main() {
  await wipe();

  await db.company.create({
    data: {
      name: "Premier Transport Group Inc.",
      dotNumber: "3829141",
      mcNumber: "1284410",
      timeZone: TZ,
      address: "2400 E Lancaster Ave, Fort Worth, TX 76103",
      phone: "(817) 555-0100",
    },
  });

  // ── Dispatchers
  const sarah = await db.dispatcher.create({
    data: { name: "Sarah Jenkins", email: "sarah.j@premiertransportgroup.com", phone: "(817) 555-0102", commissionType: "PERCENT_GROSS", commissionRate: 450 },
  });
  const kevin = await db.dispatcher.create({
    data: { name: "Kevin O'Connor", email: "kevin.o@premiertransportgroup.com", phone: "(817) 555-0177", commissionType: "PERCENT_GROSS", commissionRate: 400 },
  });

  // ── Trucks
  const t101 = await db.truck.create({
    data: {
      unitNumber: "101", make: "Freightliner", model: "Cascadia 126", year: 2023, vin: "1FUJGLDR9NL847291",
      plate: "TX-R78291", plateState: "TX", ownership: "FINANCED", odometer: 168420, mpgTenths: 74,
      status: "IN_TRANSIT", dotInspectionExpiry: day("2026-12-14"), registrationExpiry: day("2027-03-31"), dispatcherId: sarah.id,
    },
  });
  const t104 = await db.truck.create({
    data: {
      unitNumber: "104", make: "Peterbilt", model: "579 UltraLoft", year: 2022, vin: "1XP4D49X5ND918234",
      plate: "TX-H44910", plateState: "TX", ownership: "OWNED", odometer: 214500, mpgTenths: 69,
      status: "AVAILABLE", dotInspectionExpiry: day("2026-11-19"), registrationExpiry: day("2027-02-28"), dispatcherId: sarah.id,
    },
  });
  const t108 = await db.truck.create({
    data: {
      unitNumber: "108", make: "Kenworth", model: "T680 Next Gen", year: 2024, vin: "1XKYDP9X1RP772810",
      plate: "TX-P33182", plateState: "TX", ownership: "LEASED", odometer: 94200, mpgTenths: 78,
      status: "AVAILABLE", dotInspectionExpiry: day("2027-06-14"), registrationExpiry: day("2027-05-31"), dispatcherId: kevin.id,
    },
  });
  const t112 = await db.truck.create({
    data: {
      unitNumber: "112", make: "Volvo", model: "VNL 760", year: 2021, vin: "4V4NC9EH4MN610294",
      plate: "TX-K88204", plateState: "TX", ownership: "OWNED", odometer: 295100, mpgTenths: 71,
      status: "MAINTENANCE", dotInspectionExpiry: day("2026-11-04"), registrationExpiry: day("2027-01-31"), dispatcherId: kevin.id,
    },
  });

  // ── Trailers
  const tr201 = await db.trailer.create({
    data: { unitNumber: "T-201", type: "DRY_VAN", make: "Utility", year: 2022, vin: "1UYVS2539NM410221", plate: "TX-TR4410", plateState: "TX", status: "IN_USE", dotInspectionExpiry: day("2027-02-10") },
  });
  const tr204 = await db.trailer.create({
    data: { unitNumber: "T-204", type: "DRY_VAN", make: "Wabash", year: 2021, vin: "1JJV532D5ML229034", plate: "TX-TR4417", plateState: "TX", status: "IN_USE", dotInspectionExpiry: day("2026-12-02") },
  });
  const r301 = await db.trailer.create({
    data: { unitNumber: "R-301", type: "REEFER", make: "Great Dane", year: 2023, vin: "1GRAA0621PB718842", plate: "TX-TR5530", plateState: "TX", status: "AVAILABLE", dotInspectionExpiry: day("2027-04-22") },
  });

  // ── Drivers
  const dave = await db.driver.create({
    data: {
      name: "Dave Rodriguez", phone: "(214) 555-0103", email: "dave.driver@premiertransportgroup.com",
      taxClass: "W2", payMethod: "PER_LOADED_MILE", payRate: 65, status: "ON_LOAD",
      homeTerminal: "Fort Worth, TX", currentLocation: "Nashville, TN", hosHoursLeft: 6.5,
      cdlNumber: "TX-CDL-992140", cdlState: "TX", cdlExpiry: day("2027-05-19"), medicalExpiry: day("2026-11-14"),
      hireDate: day("2023-03-06"),
      dqMvr: true, dqDrugTest: true, dqClearinghouse: true, dqRoadTest: true, dqTaxForm: true, truckId: t101.id,
    },
  });
  const tyrone = await db.driver.create({
    data: {
      name: "Tyrone Washington", phone: "(469) 555-0104", email: "tyrone@premiertransportgroup.com",
      taxClass: "C1099", payMethod: "PERCENT_GROSS", payRate: 2600, status: "ON_LOAD",
      homeTerminal: "Dallas, TX", currentLocation: "Sherman, TX", hosHoursLeft: 10,
      cdlNumber: "TX-CDL-883921", cdlState: "TX", cdlExpiry: day("2028-09-11"), medicalExpiry: day("2027-04-19"),
      hireDate: day("2024-01-15"),
      dqMvr: true, dqDrugTest: true, dqClearinghouse: true, dqRoadTest: true, dqTaxForm: true, truckId: t104.id,
    },
  });
  const jason = await db.driver.create({
    data: {
      name: "Jason Kowalski", phone: "(682) 555-0119", email: "jason.k@premiertransportgroup.com",
      taxClass: "W2", payMethod: "PER_LOADED_MILE", payRate: 62, status: "AVAILABLE",
      homeTerminal: "Fort Worth, TX", currentLocation: "Fort Worth, TX", hosHoursLeft: 9.5,
      cdlNumber: "TX-CDL-771045", cdlState: "TX", cdlExpiry: day("2027-08-30"), medicalExpiry: day("2027-01-12"),
      hireDate: day("2025-02-10"),
      dqMvr: true, dqDrugTest: true, dqClearinghouse: true, dqRoadTest: true, dqTaxForm: false, truckId: t108.id,
    },
  });

  // ── Brokers & shippers
  const chr = await db.customer.create({
    data: {
      name: "C.H. Robinson Worldwide", shortName: "C.H.", type: "BROKER", mcNumber: "124001", dotNumber: "221401",
      city: "Eden Prairie", state: "MN", contactName: "Amanda Lewis", contactPhone: "(800) 323-7587", contactEmail: "amanda.lewis@chrobinson.com",
      paymentTermsDays: 30, quickPayBps: 200, creditRating: "A", creditLimitCents: 5_000_000, priorRevenueCents: 10_070_000,
    },
  });
  const tql = await db.customer.create({
    data: {
      name: "Total Quality Logistics (TQL)", shortName: "Total", type: "BROKER", mcNumber: "345021", dotNumber: "710492",
      city: "Cincinnati", state: "OH", contactName: "Brad Matthews", contactPhone: "(800) 580-3101", contactEmail: "bmatthews@tql.com",
      paymentTermsDays: 28, quickPayBps: 250, creditRating: "A", creditLimitCents: 4_500_000, priorRevenueCents: 7_960_000,
    },
  });
  const landstar = await db.customer.create({
    data: {
      name: "Landstar Ranger Inc", shortName: "Landstar", type: "BROKER", mcNumber: "166960", dotNumber: "284910",
      city: "Jacksonville", state: "FL", contactName: "Craig Reynolds", contactPhone: "(800) 872-9400", contactEmail: "creynolds@landstar.com",
      paymentTermsDays: 21, quickPayBps: 150, creditRating: "A", creditLimitCents: 6_000_000, priorRevenueCents: 6_510_000,
    },
  });
  const echo = await db.customer.create({
    data: {
      name: "Echo Global Logistics", shortName: "Echo", type: "BROKER", mcNumber: "520023", dotNumber: "1288221",
      city: "Chicago", state: "IL", contactName: "Priya Natarajan", contactPhone: "(800) 354-7993", contactEmail: "pnatarajan@echo.com",
      paymentTermsDays: 30, quickPayBps: 300, creditRating: "B+", creditLimitCents: 3_500_000, priorRevenueCents: 3_825_000,
    },
  });

  // ── Loads
  type StopIn = { type: "PICKUP" | "DELIVERY"; facilityName: string; address: string; city: string; state: string; zip: string; at: string; contactName?: string; contactPhone?: string; done?: boolean };
  const mkLoad = async (l: {
    loadNumber: string; customerId: string; brokerLoadNumber: string; rateConNumber: string;
    equipmentType: "DRY_VAN" | "REEFER"; commodity: string; weightLbs: number; temperature?: string;
    totalMiles: number; loadedMiles: number; rateCents: number; fuelAdvanceCents?: number;
    status: "AVAILABLE" | "BOOKED" | "AT_PICKUP" | "IN_TRANSIT" | "DELIVERED" | "INVOICED" | "PAID";
    driverId: string; truckId: string; trailerId: string; dispatcherId: string;
    lockedPayMethod: PayMethod; lockedPayRate: number;
    dispatchedAt: string; pickedUpAt?: string; deliveredAt?: string; stops: StopIn[];
  }) => {
    const first = l.stops[0];
    const last = l.stops[l.stops.length - 1];
    return db.load.create({
      data: {
        loadNumber: l.loadNumber, customerId: l.customerId, brokerLoadNumber: l.brokerLoadNumber, rateConNumber: l.rateConNumber,
        equipmentType: l.equipmentType, commodity: l.commodity, weightLbs: l.weightLbs, temperature: l.temperature,
        totalMiles: l.totalMiles, loadedMiles: l.loadedMiles, rateCents: l.rateCents, fuelAdvanceCents: l.fuelAdvanceCents ?? 0,
        status: l.status, driverId: l.driverId, truckId: l.truckId, trailerId: l.trailerId, dispatcherId: l.dispatcherId,
        lockedPayMethod: l.lockedPayMethod, lockedPayRate: l.lockedPayRate,
        pickupDate: at(first.at), deliveryDate: at(last.at),
        dispatchedAt: at(l.dispatchedAt), pickedUpAt: l.pickedUpAt ? at(l.pickedUpAt) : null, deliveredAt: l.deliveredAt ? at(l.deliveredAt) : null,
        stops: {
          create: l.stops.map((s, i) => ({
            sequence: i + 1, type: s.type, facilityName: s.facilityName, address: s.address, city: s.city, state: s.state, zip: s.zip,
            appointmentAt: at(s.at), contactName: s.contactName, contactPhone: s.contactPhone, completedAt: s.done ? at(s.at) : null,
          })),
        },
      },
    });
  };

  const ld9021 = await mkLoad({
    loadNumber: "LD-9021", customerId: chr.id, brokerLoadNumber: "CHR-8849102", rateConNumber: "RC-77120",
    equipmentType: "DRY_VAN", commodity: "Automotive Parts & Components", weightLbs: 38400,
    totalMiles: 735, loadedMiles: 690, rateCents: 225_000, fuelAdvanceCents: 15_000, status: "IN_TRANSIT",
    driverId: dave.id, truckId: t101.id, trailerId: tr201.id, dispatcherId: sarah.id, lockedPayMethod: "PER_LOADED_MILE", lockedPayRate: 65,
    dispatchedAt: "2026-10-18 09:15", pickedUpAt: "2026-10-19 01:40",
    stops: [
      { type: "PICKUP", facilityName: "Toyota Motor North America Logistics", address: "1555 N Stemmons Fwy", city: "Dallas", state: "TX", zip: "75207", at: "2026-10-19 01:00", contactName: "Mike Evans", contactPhone: "(214) 555-4010", done: true },
      { type: "DELIVERY", facilityName: "AutoZone Mid-South Distribution Hub", address: "4255 Distriplex Dr", city: "Memphis", state: "TN", zip: "38118", at: "2026-10-20 07:00", contactName: "Tony Vance", contactPhone: "(901) 555-8821", done: true },
      { type: "DELIVERY", facilityName: "Nissan Parts Distribution Center", address: "100 Nissan Way", city: "Smyrna", state: "TN", zip: "37167", at: "2026-10-21 02:00", contactName: "David Ross", contactPhone: "(615) 555-3319" },
    ],
  });

  const ld9024 = await mkLoad({
    loadNumber: "LD-9024", customerId: tql.id, brokerLoadNumber: "TQL-5520918", rateConNumber: "RC-80211",
    equipmentType: "REEFER", commodity: "Frozen Organic Poultry", weightLbs: 42000, temperature: "-10 F Continuous",
    totalMiles: 570, loadedMiles: 540, rateCents: 280_000, status: "DELIVERED",
    driverId: jason.id, truckId: t108.id, trailerId: r301.id, dispatcherId: kevin.id, lockedPayMethod: "PER_LOADED_MILE", lockedPayRate: 62,
    dispatchedAt: "2026-10-17 14:00", pickedUpAt: "2026-10-18 12:20", deliveredAt: "2026-10-19 08:10",
    stops: [
      { type: "PICKUP", facilityName: "Tyson Foods Springdale Plant", address: "2200 W Don Tyson Pkwy", city: "Springdale", state: "AR", zip: "72762", at: "2026-10-18 12:00", contactName: "Rachel Moore", contactPhone: "(479) 555-2290", done: true },
      { type: "DELIVERY", facilityName: "Sysco North Texas", address: "800 Trinity Dr", city: "Fort Worth", state: "TX", zip: "76102", at: "2026-10-19 08:00", contactName: "Luis Ortega", contactPhone: "(817) 555-6620", done: true },
    ],
  });

  const ld9018 = await mkLoad({
    loadNumber: "LD-9018", customerId: landstar.id, brokerLoadNumber: "LS-3390127", rateConNumber: "RC-66402",
    equipmentType: "DRY_VAN", commodity: "Consumer Electronics & Displays", weightLbs: 31500,
    totalMiles: 830, loadedMiles: 780, rateCents: 280_000, status: "INVOICED",
    driverId: tyrone.id, truckId: t104.id, trailerId: tr204.id, dispatcherId: sarah.id, lockedPayMethod: "PERCENT_GROSS", lockedPayRate: 2600,
    dispatchedAt: "2026-10-09 10:00", pickedUpAt: "2026-10-10 08:30", deliveredAt: "2026-10-11 15:45",
    stops: [
      { type: "PICKUP", facilityName: "Foxconn El Paso Assembly", address: "9330 Billy the Kid St", city: "El Paso", state: "TX", zip: "79907", at: "2026-10-10 08:00", contactName: "Ana Ruiz", contactPhone: "(915) 555-3011", done: true },
      { type: "DELIVERY", facilityName: "Best Buy Distribution Center", address: "4700 Mountain Creek Pkwy", city: "Dallas", state: "TX", zip: "75236", at: "2026-10-11 15:00", contactName: "Greg Hill", contactPhone: "(972) 555-7802", done: true },
    ],
  });

  const ld9012 = await mkLoad({
    loadNumber: "LD-9012", customerId: echo.id, brokerLoadNumber: "ECHO-7781203", rateConNumber: "RC-61190",
    equipmentType: "DRY_VAN", commodity: "Industrial Packaging Supplies", weightLbs: 27800,
    totalMiles: 505, loadedMiles: 480, rateCents: 175_000, status: "PAID",
    driverId: dave.id, truckId: t101.id, trailerId: tr201.id, dispatcherId: sarah.id, lockedPayMethod: "PER_LOADED_MILE", lockedPayRate: 65,
    dispatchedAt: "2026-10-01 09:00", pickedUpAt: "2026-10-02 07:20", deliveredAt: "2026-10-02 18:30",
    stops: [
      { type: "PICKUP", facilityName: "International Paper Texarkana Mill", address: "9978 FM 3129", city: "Texarkana", state: "TX", zip: "75501", at: "2026-10-02 07:00", contactName: "Bill Carter", contactPhone: "(903) 555-1188", done: true },
      { type: "DELIVERY", facilityName: "Uline Houston Warehouse", address: "12575 Uline Dr", city: "Houston", state: "TX", zip: "77041", at: "2026-10-02 18:00", contactName: "Nina Patel", contactPhone: "(713) 555-4471", done: true },
    ],
  });

  await mkLoad({
    loadNumber: "LD-9030", customerId: chr.id, brokerLoadNumber: "CHR-8851177", rateConNumber: "RC-81004",
    equipmentType: "DRY_VAN", commodity: "Beverage Bottles & Cans", weightLbs: 40100,
    totalMiles: 445, loadedMiles: 410, rateCents: 155_000, status: "BOOKED",
    driverId: tyrone.id, truckId: t104.id, trailerId: tr204.id, dispatcherId: sarah.id, lockedPayMethod: "PERCENT_GROSS", lockedPayRate: 2600,
    dispatchedAt: "2026-10-20 16:30",
    stops: [
      { type: "PICKUP", facilityName: "Ball Metal Beverage Container", address: "1800 S Travis St", city: "Sherman", state: "TX", zip: "75090", at: "2026-10-22 06:00", contactName: "Joe Kim", contactPhone: "(903) 555-6650" },
      { type: "DELIVERY", facilityName: "Dr Pepper Plano Bottling", address: "5301 Legacy Dr", city: "Plano", state: "TX", zip: "75024", at: "2026-10-22 14:00", contactName: "Kara Lin", contactPhone: "(972) 555-0408" },
    ],
  });

  // ── Users (one per role). All demo passwords: Password123!
  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const owner = await db.user.create({ data: { email: "marcus@premiertransportgroup.com", name: "Marcus Vance", role: "OWNER", passwordHash: hash } });
  await db.user.create({ data: { email: "sarah.j@premiertransportgroup.com", name: "Sarah Jenkins", role: "DISPATCHER", passwordHash: hash, dispatcherId: sarah.id } });
  await db.user.create({ data: { email: "kevin.o@premiertransportgroup.com", name: "Kevin O'Connor", role: "DISPATCHER", passwordHash: hash, dispatcherId: kevin.id } });
  await db.user.create({ data: { email: "dave.driver@premiertransportgroup.com", name: "Dave Rodriguez", role: "DRIVER", passwordHash: hash, driverId: dave.id } });
  await db.user.create({ data: { email: "tyrone@premiertransportgroup.com", name: "Tyrone Washington", role: "DRIVER", passwordHash: hash, driverId: tyrone.id } });
  await db.user.create({ data: { email: "jason.k@premiertransportgroup.com", name: "Jason Kowalski", role: "DRIVER", passwordHash: hash, driverId: jason.id } });
  await db.user.create({ data: { email: "linda@premiertransportgroup.com", name: "Linda Park", role: "ACCOUNTANT", passwordHash: hash } });
  await db.user.create({ data: { email: "ray@premiertransportgroup.com", name: "Ray Delgado", role: "FLEET", passwordHash: hash } });

  // ── Driver pay: per-load settlements (spec) grouped into pay statements (video)
  const st038 = await db.payStatement.create({
    data: {
      number: "SET-2026-038", driverId: dave.id, periodStart: day("2026-09-30"), periodEnd: day("2026-10-06"),
      grossCents: 31_200, bonusCents: 7_500, netCents: 38_700, status: "PAID", paymentRef: "DIR-DEP-9941",
      paidAt: at("2026-10-07 10:00"), paidById: owner.id,
    },
  });
  await db.settlement.create({
    data: {
      loadId: ld9012.id, driverId: dave.id, miles: 480, payMethod: "PER_LOADED_MILE", payRate: 65,
      grossCents: 31_200, advanceCents: 0, netCents: 31_200, status: "PAID", paidAt: at("2026-10-07 10:00"), paidById: owner.id, statementId: st038.id, paymentRef: "DIR-DEP-9941",
    },
  });
  const st039 = await db.payStatement.create({
    data: {
      number: "SET-2026-039", driverId: tyrone.id, periodStart: day("2026-10-07"), periodEnd: day("2026-10-14"),
      grossCents: 72_800, fuelCardCents: 24_550, cashAdvanceCents: 10_000, otherDeductCents: 10_000, netCents: 28_250,
      status: "PAID", paymentRef: "DIR-DEP-9988", paidAt: at("2026-10-15 10:00"), paidById: owner.id,
    },
  });
  await db.settlement.create({
    data: {
      loadId: ld9018.id, driverId: tyrone.id, miles: 780, payMethod: "PERCENT_GROSS", payRate: 2600,
      grossCents: 72_800, advanceCents: 0, netCents: 72_800, status: "PAID", paidAt: at("2026-10-15 10:00"), paidById: owner.id, statementId: st039.id, paymentRef: "DIR-DEP-9988",
    },
  });
  // LD-9024 was delivered and not yet paid → Due
  await db.settlement.create({
    data: {
      loadId: ld9024.id, driverId: jason.id, miles: 540, payMethod: "PER_LOADED_MILE", payRate: 62,
      grossCents: 540 * 62, advanceCents: 0, netCents: 540 * 62, status: "DUE",
    },
  });

  // ── Invoices (AR)
  await db.invoice.create({
    data: {
      number: "INV-1040", loadId: ld9012.id, customerId: echo.id, issueDate: day("2026-10-06"), dueDate: day("2026-11-05"),
      amountCents: 175_000, balanceCents: 0, status: "PAID", paidAt: at("2026-10-16 11:00"),
      payments: { create: { date: day("2026-10-16"), amountCents: 175_000, method: "ACH", reference: "ECHO-ACH-55120" } },
    },
  });
  await db.invoice.create({
    data: {
      number: "INV-1041", loadId: ld9018.id, customerId: landstar.id, issueDate: day("2026-10-13"), dueDate: day("2026-11-03"),
      amountCents: 280_000, balanceCents: 280_000, status: "UNPAID", factored: true, factorAdvBps: 9500,
    },
  });

  // ── Operating expenses
  await db.expense.createMany({
    data: [
      { date: day("2026-10-17"), category: "FUEL", payee: "Pilot Travel Center #412", description: "Diesel fuel (110.0 gal @ $3.75/gal)", truckId: t101.id, method: "FUEL CARD", amountCents: 41_250 },
      { date: day("2026-10-14"), category: "FACTORING_FEES", payee: "Triumph Business Capital", description: "Factoring fee 3.0% on Invoice INV-1041 ($2,800.00)", method: "ACH", amountCents: 8_400 },
      { date: day("2026-10-11"), category: "REPAIRS_MAINTENANCE", payee: "FleetPride Heavy Duty Truck Parts", description: "Brake shoes and steer axle air chambers for Unit 112", truckId: t112.id, method: "CARD", amountCents: 68_000 },
      { date: day("2026-10-09"), category: "TRUCK_PAYMENT", payee: "Daimler Truck Financial", description: "Monthly note financing for 2023 Cascadia 101", truckId: t101.id, method: "ACH", amountCents: 245_000 },
      { date: day("2026-10-07"), category: "INSURANCE", payee: "Progressive Commercial Insurance", description: "Monthly commercial auto liability & physical damage premium", method: "ACH", amountCents: 185_000 },
      { date: day("2026-10-05"), category: "TOLLS", payee: "PrePass / BestPass", description: "Oklahoma Turnpike toll transponder charges", truckId: t101.id, method: "CARD", amountCents: 4_450 },
    ],
  });

  // ── Fuel purchases (IFTA)
  await db.fuelPurchase.createMany({
    data: [
      { date: day("2026-10-18"), truckId: t101.id, driverId: dave.id, location: "Love's Travel Stop #520, Sulphur Springs, TX", state: "TX", gallonsTenths: 1154, pricePerGalMils: 3699, totalCents: 42_686, odometer: 168120, mpgTenths: 74, paymentCard: "EFS Fleet Card #9411" },
      { date: day("2026-10-17"), truckId: t108.id, driverId: jason.id, location: "Pilot Travel Center #302, Little Rock, AR", state: "AR", gallonsTenths: 982, pricePerGalMils: 3749, totalCents: 36_815, odometer: 93850, mpgTenths: 78, paymentCard: "EFS Fleet Card #9412" },
      { date: day("2026-10-13"), truckId: t104.id, driverId: tyrone.id, location: "TA Petro #110, Pecos, TX", state: "TX", gallonsTenths: 650, pricePerGalMils: 3779, totalCents: 24_564, odometer: 214100, mpgTenths: 69, paymentCard: "Comdata Fleet Card #3819" },
    ],
  });

  // ── Maintenance
  await db.maintenanceRecord.createMany({
    data: [
      { truckId: t112.id, date: day("2026-10-11"), type: "Brakes", vendor: "FleetPride Heavy Duty Truck Parts", description: "Brake shoes and steer axle air chambers", odometer: 295100, costCents: 68_000, nextDueDate: day("2027-04-11") },
      { truckId: t101.id, date: day("2026-09-02"), type: "PM Service", vendor: "Freightliner of Fort Worth", description: "PM-A: oil, filters, chassis lube, DOT walkaround", odometer: 160250, costCents: 52_500, nextDueDate: day("2026-11-01") },
      { truckId: t104.id, date: day("2026-08-21"), type: "Tires", vendor: "Love's Truck Care", description: "Two drive tires replaced (Bridgestone M726)", odometer: 205900, costCents: 118_000 },
    ],
  });

  // ── Company compliance documents
  await db.document.createMany({
    data: [
      { entityType: "Company", name: "MC Operating Authority (MC-1284410)", category: "Operating Authority" },
      { entityType: "Company", name: "Certificate of Insurance — Progressive", category: "Insurance", expiresAt: day("2027-03-01") },
      { entityType: "Company", name: "IFTA License (TX)", category: "IFTA", expiresAt: day("2026-12-31") },
      { entityType: "Company", name: "UCR Registration 2026", category: "UCR", expiresAt: day("2026-12-31") },
      { entityType: "Company", name: "IRP Cab Card Fleet", category: "IRP / Cab Card", expiresAt: day("2027-03-31") },
    ],
  });

  // ── Premier examples from the upgrade list ────────────────────────────────
  // Box trucks: each with its own inside size and equipment.
  const t572 = await db.truck.create({
    data: {
      unitNumber: "572", truckType: "BOX_TRUCK", cabType: "—", make: "Isuzu", model: "NRR 26' Box", year: 2023, vin: "54DK6S163PSG57201", plate: "TX-B57201", plateState: "TX",
      odometer: 61200, mpgTenths: 105, status: "AVAILABLE", dotInspectionExpiry: day("2027-05-10"), registrationExpiry: day("2027-04-30"), dispatcherId: sarah.id,
      insideLengthIn: 314, insideWidthIn: 98, insideHeightIn: 102, rearDoorWidthIn: 92, rearDoorHeightIn: 96, deckHeightIn: 48, liftgateCapacityLbs: 3000, maxPayloadLbs: 10000,
      equipment: { create: [{ item: "LIFTGATE", count: 1 }, { item: "PALLET_JACK", count: 1 }, { item: "LOAD_BARS_STRAPS", count: 12 }, { item: "MOVING_BLANKETS", count: 24 }] },
    },
  });
  const t578 = await db.truck.create({
    data: {
      unitNumber: "578", truckType: "BOX_TRUCK", cabType: "—", make: "Hino", model: "L6 24' Box", year: 2022, vin: "5PVNJ8JV8N4S57801", plate: "TX-B57801", plateState: "TX",
      odometer: 88400, mpgTenths: 110, status: "AVAILABLE", dotInspectionExpiry: day("2027-02-20"), registrationExpiry: day("2027-02-28"), dispatcherId: kevin.id,
      insideLengthIn: 288, insideWidthIn: 94, insideHeightIn: 90, rearDoorWidthIn: 88, rearDoorHeightIn: 86, maxPayloadLbs: 8000,
      equipment: { create: [{ item: "HAND_TRUCK", count: 1 }, { item: "LOAD_BARS_STRAPS", count: 8 }] },
    },
  });
  await db.truckPair.create({ data: { truckAId: t572.id, truckBId: t578.id } });
  await db.truckPair.create({ data: { truckAId: t101.id, truckBId: t104.id } });

  // Owners: John Smith 40% / Mary Jones 60% of Unit 101; John pays 100% of its truck payment. Company % for costs with no truck.
  const john = await db.owner.create({ data: { name: "John Smith", email: "john.smith@example.com" } });
  const mary = await db.owner.create({ data: { name: "Mary Jones", email: "mary.jones@example.com" } });
  const from = day("2026-01-01");
  await db.ownerShare.createMany({
    data: [
      { scope: "TRUCK", truckId: t101.id, ownerId: john.id, bps: 4000, effectiveFrom: from },
      { scope: "TRUCK", truckId: t101.id, ownerId: mary.id, bps: 6000, effectiveFrom: from },
      { scope: "TRUCK", truckId: t101.id, ownerId: john.id, bps: 10000, category: "TRUCK_PAYMENT", effectiveFrom: from },
      { scope: "COMPANY", ownerId: john.id, bps: 4000, effectiveFrom: from },
      { scope: "COMPANY", ownerId: mary.id, bps: 6000, effectiveFrom: from },
    ],
  });

  // A liability policy covering Units 101, 104 and 108, split equally ($1,850 / 3 = $616.67 each).
  await db.insurancePolicy.create({
    data: {
      carrier: "Progressive Commercial", policyNumber: "PGR-CA-2026-7781", type: "LIABILITY", startDate: day("2026-11-01"), endDate: day("2027-10-31"),
      premiumCents: 185_000, premiumPeriod: "MONTHLY", splitMethod: "EQUAL",
      units: { create: [t101, t104, t108].map((t) => ({ truckId: t.id, addedOn: day("2026-11-01") })) },
    },
  });

  // Maria does safety paperwork for $2,000 a month.
  await db.teamMember.create({ data: { name: "Maria Lopez", kind: "CONTRACTOR", payType: "MONTHLY", payAmountCents: 200_000, email: "maria.safety@example.com", startDate: day("2026-01-01") } });

  // Every fuel receipt and maintenance service has its expense (the app keeps them in step from now on).
  for (const f of await db.fuelPurchase.findMany()) {
    const e = await db.expense.create({ data: { date: f.date, category: "FUEL", payee: f.location.split(",")[0], description: `Diesel fuel (${((f.gallonsTenths ?? 0) / 10).toFixed(1)} gal)`, truckId: f.truckId, method: "FUEL CARD", amountCents: f.totalCents, source: "FUEL", sourceId: f.id } });
    await db.fuelPurchase.update({ where: { id: f.id }, data: { expenseId: e.id, cardLast4: f.paymentCard?.match(/(\d{4})$/)?.[1] ?? null } });
  }
  await db.expense.deleteMany({ where: { category: "REPAIRS_MAINTENANCE", source: null, payee: "FleetPride Heavy Duty Truck Parts" } });
  for (const m of await db.maintenanceRecord.findMany()) {
    const e = await db.expense.create({ data: { date: m.date, category: m.type === "Tires" ? "TIRES" : "REPAIRS_MAINTENANCE", payee: m.vendor, description: `${m.type}: ${m.description}`, truckId: m.truckId, trailerId: m.trailerId, method: "CARD", amountCents: m.costCents, source: "MAINTENANCE", sourceId: m.id } });
    await db.maintenanceRecord.update({ where: { id: m.id }, data: { expenseId: e.id } });
  }
  // The statements' amounts as pay lines (bonus, and the old deductions for the record).
  await db.payStatement.update({ where: { id: st038.id }, data: { payDate: day("2026-10-07"), lines: { create: [
    { kind: "LOAD", description: "LD-9012 pay", loadId: ld9012.id, amountCents: 31_200, sortOrder: 1 },
    { kind: "BONUS", description: "Safety / on-time bonus", amountCents: 7_500, sortOrder: 2 },
  ] } } });
  await db.payStatement.update({ where: { id: st039.id }, data: { payDate: day("2026-10-15"), lines: { create: [
    { kind: "LOAD", description: "LD-9018 pay (26% of $2,800.00)", loadId: ld9018.id, rateText: "26%", baseCents: 280_000, amountCents: 72_800, sortOrder: 1 },
    { kind: "DEDUCTION", description: "Fuel card", amountCents: -24_550, sortOrder: 2 },
    { kind: "ADVANCE_REPAYMENT", description: "Cash advance repayment", amountCents: -10_000, sortOrder: 3 },
    { kind: "DEDUCTION", description: "Insurance / escrow / other", amountCents: -10_000, sortOrder: 4 },
  ] } } });

  await db.auditLog.create({
    data: { userId: owner.id, action: "USER_CREATED", entityType: "System", entityId: "seed", summary: "Sample data loaded" },
  });

  // Everything above belongs to Premier (more than one company can use the app; each company's data is kept apart).
  const premier = await db.company.findFirstOrThrow({ orderBy: { createdAt: "asc" } });
  for (const t of ["User", "AuditLog", "Dispatcher", "Driver", "Truck", "TruckPair", "Trailer", "Customer", "Load", "Settlement", "PayStatement", "TeamMember", "Advance", "PayPeriod", "Owner", "OwnerShare", "InsurancePolicy", "Invoice", "Expense", "RecurringExpense", "FuelPurchase", "FuelImport", "MaintenanceRecord", "Document", "ListItem", "Task", "CheckResolution", "PaperCheck", "TimeOffRequest", "LetterTemplate", "Letter", "DriverApplication", "ApplicationLink", "HiringForm", "TireRecord", "Incident"]) {
    await db.$executeRawUnsafe(`UPDATE "${t}" SET "companyId" = $1 WHERE "companyId" IS NULL`, premier.id);
  }
  // Lists are kept between re-seeds; attach any left from a deleted company (one copy of each item).
  await db.$executeRawUnsafe(
    `DELETE FROM "ListItem" o WHERE o."companyId" NOT IN (SELECT id FROM "Company")
       AND EXISTS (SELECT 1 FROM "ListItem" k WHERE k.kind = o.kind AND k.code = o.code
         AND (k."companyId" = $1 OR (k."companyId" NOT IN (SELECT id FROM "Company") AND k.id < o.id)))`,
    premier.id,
  );
  await db.$executeRawUnsafe(`UPDATE "ListItem" SET "companyId" = $1 WHERE "companyId" NOT IN (SELECT id FROM "Company")`, premier.id);

  console.log("Seed complete. Demo password for all users:", DEMO_PASSWORD);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
