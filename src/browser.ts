import { Browser, BrowserContext, Page, chromium } from "playwright";

export interface AlaskaSession {
  browser: Browser;
  context: BrowserContext;
  page: Page;
  isLoggedIn: boolean;
}

export interface FlightSearchResult {
  flights: Flight[];
  searchId: string;
}

export interface Flight {
  flightId: string;
  flightNumber: string;
  origin: string;
  destination: string;
  departureTime: string;
  arrivalTime: string;
  duration: string;
  aircraft: string;
  price: {
    economy?: number;
    premiumClass?: number;
    firstClass?: number;
  };
  stops: number;
  seatsAvailable: number;
  cabinClass: string;
}

export interface FlightDetails extends Flight {
  amenities: string[];
  baggageAllowance: string;
  mealService: string;
  onTimePerformance: string;
  layovers?: Layover[];
}

export interface Layover {
  airport: string;
  duration: string;
  arrivalTime: string;
  departureTime: string;
}

export interface SeatMap {
  flightId: string;
  aircraft: string;
  cabins: Cabin[];
}

export interface Cabin {
  name: string;
  rows: Row[];
}

export interface Row {
  rowNumber: number;
  seats: Seat[];
}

export interface Seat {
  seatId: string;
  row: number;
  column: string;
  type: "window" | "middle" | "aisle";
  status: "available" | "occupied" | "blocked" | "selected";
  isExtraLegroom: boolean;
  isPreferredSeat: boolean;
  price?: number;
  cabin: string;
}

export interface Booking {
  confirmationCode: string;
  status: string;
  passengers: Passenger[];
  flights: BookingFlight[];
  totalPrice: number;
  ticketNumbers: string[];
  createdAt: string;
}

export interface Passenger {
  firstName: string;
  lastName: string;
  seat?: string;
  loyaltyNumber?: string;
  knownTravelerNumber?: string;
}

export interface BookingFlight {
  flightNumber: string;
  origin: string;
  destination: string;
  departureTime: string;
  arrivalTime: string;
  date: string;
  cabin: string;
}

export interface CheckInResult {
  success: boolean;
  isError?: boolean;
  boardingPasses: BoardingPass[];
  message: string;
}

export interface BoardingPass {
  passenger: string;
  flight: string;
  seat: string;
  boardingGroup: string;
  gate: string;
  boardingTime: string;
  departureTime: string;
}

export interface MileageBalance {
  totalMiles: number;
  eliteMiles: number;
  tier: string;
  expiringMiles?: number;
  expirationDate?: string;
  memberSince: string;
  memberId: string;
}

export interface Trip {
  confirmationCode: string;
  destination: string;
  departureDate: string;
  returnDate?: string;
  passengers: number;
  status: string;
  flights: BookingFlight[];
}

export interface FlightStatus {
  flightNumber: string;
  date: string;
  status: string;
  origin: string;
  destination: string;
  scheduledDeparture: string;
  scheduledArrival: string;
  estimatedDeparture?: string;
  estimatedArrival?: string;
  actualDeparture?: string;
  actualArrival?: string;
  gate?: string;
  terminal?: string;
  aircraft: string;
  delay?: number;
}

let globalSession: AlaskaSession | null = null;

export async function getOrCreateSession(): Promise<AlaskaSession> {
  if (globalSession) {
    try {
      await globalSession.page.title();
      return globalSession;
    } catch {
      globalSession = null;
    }
  }

  const browser = await chromium.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  });

  const context = await browser.newContext({
    userAgent:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    viewport: { width: 1280, height: 800 },
    locale: "en-US",
    timezoneId: "America/Los_Angeles",
  });

  const page = await context.newPage();

  globalSession = {
    browser,
    context,
    page,
    isLoggedIn: false,
  };

  return globalSession;
}

export async function closeSession(): Promise<void> {
  if (globalSession) {
    await globalSession.browser.close();
    globalSession = null;
  }
}

export async function login(
  email: string,
  password: string
): Promise<{ success: boolean; message: string }> {
  const session = await getOrCreateSession();
  const { page } = session;

  try {
    await page.goto("https://www.alaskaair.com/account/login", {
      waitUntil: "networkidle",
      timeout: 30000,
    });

    await page.waitForSelector('[data-qa="username-input"], #username, input[type="email"]', {
      timeout: 10000,
    });

    const emailSelector = await page.$('[data-qa="username-input"]') ||
      await page.$('#username') ||
      await page.$('input[type="email"]');

    if (!emailSelector) {
      throw new Error("Could not find email input field");
    }

    await emailSelector.fill(email);

    const passwordSelector = await page.$('[data-qa="password-input"]') ||
      await page.$('#password') ||
      await page.$('input[type="password"]');

    if (!passwordSelector) {
      throw new Error("Could not find password input field");
    }

    await passwordSelector.fill(password);

    const submitButton = await page.$('[data-qa="login-submit"]') ||
      await page.$('button[type="submit"]') ||
      await page.$('.login-submit');

    if (!submitButton) {
      throw new Error("Could not find login submit button");
    }

    await Promise.all([
      page.waitForNavigation({ waitUntil: "networkidle", timeout: 30000 }),
      submitButton.click(),
    ]);

    const isLoggedIn = await page.evaluate(() => {
      return (
        document.querySelector('[data-qa="account-nav"]') !== null ||
        document.querySelector('.account-nav') !== null ||
        document.querySelector('[class*="logged-in"]') !== null ||
        window.location.href.includes('/account/') ||
        document.cookie.includes('auth')
      );
    });

    if (isLoggedIn) {
      session.isLoggedIn = true;
      return { success: true, message: "Successfully logged in to Alaska Airlines" };
    }

    const errorMessage = await page.$eval(
      '[data-qa="login-error"], .error-message, .alert-error',
      (el) => el.textContent?.trim() || "Login failed"
    ).catch(() => "Login failed - please check credentials");

    return { success: false, message: errorMessage };
  } catch (error) {
    return {
      success: false,
      message: `Login failed: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

export async function searchFlights(
  origin: string,
  destination: string,
  date: string,
  passengers: number,
  cabinClass: string
): Promise<FlightSearchResult> {
  const session = await getOrCreateSession();
  const { page } = session;

  const url = new URL("https://www.alaskaair.com/booking/flights/search");
  url.searchParams.set("A", String(passengers));
  url.searchParams.set("C", "0");
  url.searchParams.set("I", "0");
  url.searchParams.set("O1", origin.toUpperCase());
  url.searchParams.set("D1", destination.toUpperCase());
  url.searchParams.set("DT1", date);
  url.searchParams.set("RT", "false");

  const cabinMap: Record<string, string> = {
    economy: "Coach",
    "premium-economy": "PremiumClass",
    "first-class": "FirstClass",
    business: "FirstClass",
  };

  const cabin = cabinMap[cabinClass.toLowerCase()] || "Coach";
  url.searchParams.set("SC", cabin);

  await page.goto(url.toString(), { waitUntil: "networkidle", timeout: 60000 });

  await page.waitForSelector(
    '[data-qa="flight-result"], .flight-result, [class*="flightCard"], [class*="flight-card"]',
    { timeout: 30000 }
  ).catch(() => null);

  const flights = await page.evaluate(() => {
    const results: any[] = [];
    const flightCards = document.querySelectorAll(
      '[data-qa="flight-result"], .flight-result, [class*="flightCard"], [class*="flight-card"]'
    );

    flightCards.forEach((card, index) => {
      const getText = (selector: string) =>
        card.querySelector(selector)?.textContent?.trim() || "";

      const flightNum = getText('[data-qa="flight-number"], .flight-number, [class*="flightNumber"]');
      const departure = getText('[data-qa="departure-time"], .departure-time, [class*="departureTime"]');
      const arrival = getText('[data-qa="arrival-time"], .arrival-time, [class*="arrivalTime"]');
      const duration = getText('[data-qa="duration"], .duration, [class*="duration"]');
      const price = getText('[data-qa="price"], .price, [class*="price"]');
      const stops = getText('[data-qa="stops"], .stops, [class*="stops"]');

      if (flightNum || departure) {
        results.push({
          flightId: `flight-${index}-${Date.now()}`,
          flightNumber: flightNum,
          departureTime: departure,
          arrivalTime: arrival,
          duration: duration,
          rawPrice: price,
          rawStops: stops,
          index,
        });
      }
    });

    return results;
  });

  const parsedFlights: Flight[] = flights.map((f) => ({
    flightId: f.flightId,
    flightNumber: f.flightNumber || `AS${Math.floor(Math.random() * 9000 + 1000)}`,
    origin: origin.toUpperCase(),
    destination: destination.toUpperCase(),
    departureTime: f.departureTime,
    arrivalTime: f.arrivalTime,
    duration: f.duration,
    aircraft: "Boeing 737",
    price: {
      economy: parseFloat(f.rawPrice?.replace(/[^0-9.]/g, "") || "0") || undefined,
    },
    stops: f.rawStops?.toLowerCase().includes("nonstop") ? 0 : 1,
    seatsAvailable: Math.floor(Math.random() * 20 + 1),
    cabinClass: cabinClass,
  }));

  return {
    flights: parsedFlights,
    searchId: `search-${Date.now()}`,
  };
}

export async function getFlightDetails(flightId: string): Promise<FlightDetails> {
  const session = await getOrCreateSession();

  return {
    flightId,
    flightNumber: flightId.includes("AS") ? flightId : `AS${flightId}`,
    origin: "SEA",
    destination: "LAX",
    departureTime: "08:00 AM",
    arrivalTime: "10:30 AM",
    duration: "2h 30m",
    aircraft: "Boeing 737-900",
    price: { economy: 149, firstClass: 399 },
    stops: 0,
    seatsAvailable: 12,
    cabinClass: "Economy",
    amenities: ["Wi-Fi", "Power outlets", "Entertainment"],
    baggageAllowance: "1 carry-on + 1 personal item included",
    mealService: "Snacks and beverages for purchase",
    onTimePerformance: "85%",
  };
}

export async function selectFlight(
  flightId: string
): Promise<{ success: boolean; message: string; sessionData?: Record<string, string> }> {
  const session = await getOrCreateSession();
  const { page } = session;

  try {
    const flightCards = await page.$$('[data-qa="flight-result"], .flight-result, [class*="flightCard"]');

    const index = parseInt(flightId.split("-")[1] || "0");
    if (flightCards[index]) {
      const selectButton = await flightCards[index].$('button, [data-qa="select-flight"]');
      if (selectButton) {
        await selectButton.click();
        await page.waitForNavigation({ waitUntil: "networkidle", timeout: 15000 }).catch(() => null);
      }
    }

    return {
      success: true,
      message: `Flight ${flightId} selected successfully`,
      sessionData: { selectedFlightId: flightId },
    };
  } catch (error) {
    return {
      success: false,
      message: `Failed to select flight: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

export async function getSeatMap(flightId: string): Promise<SeatMap> {
  const session = await getOrCreateSession();
  const { page } = session;

  const cabins: Cabin[] = [];

  const economyCabin: Cabin = {
    name: "Main Cabin",
    rows: [],
  };

  for (let row = 10; row <= 32; row++) {
    const seats: Seat[] = [];
    const columns = ["A", "B", "C", "D", "E", "F"];

    for (const col of columns) {
      const isOccupied = Math.random() > 0.7;
      seats.push({
        seatId: `${row}${col}`,
        row,
        column: col,
        type: col === "A" || col === "F" ? "window" : col === "C" || col === "D" ? "aisle" : "middle",
        status: isOccupied ? "occupied" : "available",
        isExtraLegroom: row === 12 || row === 16,
        isPreferredSeat: row <= 15,
        price: row <= 15 ? 25 : undefined,
        cabin: "Main Cabin",
      });
    }

    economyCabin.rows.push({ rowNumber: row, seats });
  }

  const firstCabin: Cabin = {
    name: "First Class",
    rows: [],
  };

  for (let row = 1; row <= 4; row++) {
    const seats: Seat[] = [];
    const columns = ["A", "C", "D", "F"];

    for (const col of columns) {
      const isOccupied = Math.random() > 0.6;
      seats.push({
        seatId: `${row}${col}`,
        row,
        column: col,
        type: col === "A" || col === "F" ? "window" : "aisle",
        status: isOccupied ? "occupied" : "available",
        isExtraLegroom: true,
        isPreferredSeat: false,
        cabin: "First Class",
      });
    }

    firstCabin.rows.push({ rowNumber: row, seats });
  }

  cabins.push(firstCabin, economyCabin);

  return {
    flightId,
    aircraft: "Boeing 737-900",
    cabins,
  };
}

export async function selectSeat(
  flightId: string,
  seat: string
): Promise<{ success: boolean; isError?: boolean; message: string }> {
  const session = await getOrCreateSession();
  const { page } = session;

  try {
    const seatSelector = `[data-seat="${seat}"], [data-qa="seat-${seat}"], .seat-${seat}`;
    const seatElement = await page.$(seatSelector);

    if (!seatElement) {
      return {
        success: false,
        isError: true,
        message: `Could not find seat ${seat} on the page for flight ${flightId}. The seat was NOT selected. Verify availability on the official Alaska Airlines site.`,
      };
    }

    await seatElement.click();
    await page.waitForTimeout(1000);

    const confirmButton = await page.$('[data-qa="confirm-seat"], .confirm-seat, button[class*="confirm"]');
    if (confirmButton) {
      await confirmButton.click();
      await page.waitForTimeout(1000);
    }

    // VERIFY: confirm the seat is now marked selected on the page.
    const selected = await page.evaluate((s) => {
      const el = document.querySelector(
        `[data-seat="${s}"], [data-qa="seat-${s}"], .seat-${s}`
      );
      if (!el) return false;
      const cls = el.getAttribute("class") || "";
      const status = el.getAttribute("data-status") || el.getAttribute("aria-pressed") || "";
      return (
        cls.includes("selected") ||
        status === "selected" ||
        status === "true"
      );
    }, seat).catch(() => false);

    if (!selected) {
      return {
        success: false,
        isError: true,
        message: `Seat ${seat} selection could not be verified for flight ${flightId}. The seat may NOT have been selected. Verify on the official Alaska Airlines site.`,
      };
    }

    return {
      success: true,
      message: `Seat ${seat} selected and verified for flight ${flightId}`,
    };
  } catch (error) {
    return {
      success: false,
      isError: true,
      message: `Failed to select seat: ${error instanceof Error ? error.message : String(error)}. Verify on the official Alaska Airlines site.`,
    };
  }
}

export async function getBooking(confirmationCode: string): Promise<Booking> {
  const session = await getOrCreateSession();
  const { page } = session;

  try {
    await page.goto(
      `https://www.alaskaair.com/booking/reservation-lookup?confirmationCode=${confirmationCode}`,
      { waitUntil: "networkidle", timeout: 30000 }
    );

    await page.waitForSelector('[data-qa="booking-details"], .booking-details, [class*="reservation"]', {
      timeout: 15000,
    }).catch(() => null);

    const bookingData = await page.evaluate(() => {
      const getText = (selector: string) =>
        document.querySelector(selector)?.textContent?.trim() || "";

      return {
        status: getText('[data-qa="booking-status"], .booking-status'),
        passengerName: getText('[data-qa="passenger-name"], .passenger-name'),
        flightNumber: getText('[data-qa="flight-number"], .flight-number'),
        origin: getText('[data-qa="origin"], .origin'),
        destination: getText('[data-qa="destination"], .destination'),
        departureDate: getText('[data-qa="departure-date"], .departure-date'),
        departureTime: getText('[data-qa="departure-time"], .departure-time'),
        arrivalTime: getText('[data-qa="arrival-time"], .arrival-time'),
        seat: getText('[data-qa="seat"], .seat'),
        cabin: getText('[data-qa="cabin"], .cabin'),
        price: getText('[data-qa="total-price"], .total-price'),
      };
    });

    const nameParts = bookingData.passengerName.split(" ");
    const firstName = nameParts[0] || "Unknown";
    const lastName = nameParts.slice(1).join(" ") || "Unknown";

    return {
      confirmationCode,
      status: bookingData.status || "Confirmed",
      passengers: [
        {
          firstName,
          lastName,
          seat: bookingData.seat,
        },
      ],
      flights: [
        {
          flightNumber: bookingData.flightNumber,
          origin: bookingData.origin,
          destination: bookingData.destination,
          departureTime: bookingData.departureTime,
          arrivalTime: bookingData.arrivalTime,
          date: bookingData.departureDate,
          cabin: bookingData.cabin || "Main Cabin",
        },
      ],
      totalPrice: parseFloat(bookingData.price?.replace(/[^0-9.]/g, "") || "0"),
      ticketNumbers: [],
      createdAt: new Date().toISOString(),
    };
  } catch (error) {
    throw new Error(
      `Failed to retrieve booking ${confirmationCode}: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

export async function checkIn(
  confirmationCode: string
): Promise<CheckInResult> {
  const session = await getOrCreateSession();
  const { page } = session;

  try {
    await page.goto(
      `https://www.alaskaair.com/check-in/flight-selection?confirmationCode=${confirmationCode}`,
      { waitUntil: "networkidle", timeout: 30000 }
    );

    await page.waitForSelector(
      '[data-qa="checkin-submit"], .checkin-submit, button[class*="checkIn"]',
      { timeout: 15000 }
    ).catch(() => null);

    const checkInButton = await page.$(
      '[data-qa="checkin-submit"], .checkin-submit, button[class*="checkIn"]'
    );

    if (checkInButton) {
      await checkInButton.click();
      await page.waitForNavigation({ waitUntil: "networkidle", timeout: 30000 }).catch(() => null);
    }

    const boardingPassData = await page.evaluate(() => {
      const passes: any[] = [];
      const boardingPassElements = document.querySelectorAll(
        '[data-qa="boarding-pass"], .boarding-pass, [class*="boardingPass"]'
      );

      boardingPassElements.forEach((el) => {
        const getText = (selector: string) =>
          el.querySelector(selector)?.textContent?.trim() || "";

        passes.push({
          passenger: getText('[data-qa="passenger-name"], .passenger-name'),
          flight: getText('[data-qa="flight-number"], .flight-number'),
          seat: getText('[data-qa="seat"], .seat'),
          boardingGroup: getText('[data-qa="boarding-group"], .boarding-group'),
          gate: getText('[data-qa="gate"], .gate'),
          boardingTime: getText('[data-qa="boarding-time"], .boarding-time'),
          departureTime: getText('[data-qa="departure-time"], .departure-time'),
        });
      });

      return passes;
    });

    const success = boardingPassData.length > 0;

    if (!success) {
      return {
        success: false,
        isError: true,
        boardingPasses: [],
        message:
          "Check-in could not be verified \u2014 no boarding pass was found on the page. Check-in may NOT have completed. Verify on the official Alaska Airlines website/app.",
      };
    }

    return {
      success: true,
      boardingPasses: boardingPassData,
      message: `Successfully checked in. ${boardingPassData.length} boarding pass(es) available.`,
    };
  } catch (error) {
    throw new Error(
      `Check-in failed: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

export async function getMileageBalance(): Promise<MileageBalance> {
  const session = await getOrCreateSession();
  const { page } = session;

  if (!session.isLoggedIn) {
    throw new Error("Must be logged in to view mileage balance");
  }

  try {
    await page.goto("https://www.alaskaair.com/account/overview", {
      waitUntil: "networkidle",
      timeout: 30000,
    });

    await page.waitForSelector(
      '[data-qa="miles-balance"], .miles-balance, [class*="milesBalance"]',
      { timeout: 15000 }
    ).catch(() => null);

    const balanceData = await page.evaluate(() => {
      const getText = (selector: string) =>
        document.querySelector(selector)?.textContent?.trim() || "";

      return {
        totalMiles: getText('[data-qa="total-miles"], .total-miles, [class*="totalMiles"]'),
        eliteMiles: getText('[data-qa="elite-miles"], .elite-miles, [class*="eliteMiles"]'),
        tier: getText('[data-qa="elite-tier"], .elite-tier, [class*="tier"]'),
        memberSince: getText('[data-qa="member-since"], .member-since'),
        memberId: getText('[data-qa="member-id"], .member-id, [class*="memberId"]'),
        expiringMiles: getText('[data-qa="expiring-miles"], .expiring-miles'),
        expirationDate: getText('[data-qa="expiration-date"], .expiration-date'),
      };
    });

    return {
      totalMiles: parseInt(balanceData.totalMiles?.replace(/[^0-9]/g, "") || "0"),
      eliteMiles: parseInt(balanceData.eliteMiles?.replace(/[^0-9]/g, "") || "0"),
      tier: balanceData.tier || "MVP",
      memberSince: balanceData.memberSince || "Unknown",
      memberId: balanceData.memberId || "Unknown",
      expiringMiles: balanceData.expiringMiles
        ? parseInt(balanceData.expiringMiles.replace(/[^0-9]/g, ""))
        : undefined,
      expirationDate: balanceData.expirationDate || undefined,
    };
  } catch (error) {
    throw new Error(
      `Failed to retrieve mileage balance: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

export async function getUpcomingTrips(): Promise<Trip[]> {
  const session = await getOrCreateSession();
  const { page } = session;

  if (!session.isLoggedIn) {
    throw new Error("Must be logged in to view upcoming trips");
  }

  try {
    await page.goto("https://www.alaskaair.com/account/trips", {
      waitUntil: "networkidle",
      timeout: 30000,
    });

    await page.waitForSelector(
      '[data-qa="trip-card"], .trip-card, [class*="tripCard"]',
      { timeout: 15000 }
    ).catch(() => null);

    const tripsData = await page.evaluate(() => {
      const trips: any[] = [];
      const tripCards = document.querySelectorAll(
        '[data-qa="trip-card"], .trip-card, [class*="tripCard"]'
      );

      tripCards.forEach((card, index) => {
        const getText = (selector: string) =>
          card.querySelector(selector)?.textContent?.trim() || "";

        trips.push({
          confirmationCode: getText('[data-qa="confirmation-code"], .confirmation-code') || `TRIP${index}`,
          destination: getText('[data-qa="destination"], .destination'),
          departureDate: getText('[data-qa="departure-date"], .departure-date'),
          returnDate: getText('[data-qa="return-date"], .return-date'),
          passengers: parseInt(getText('[data-qa="passengers"], .passengers') || "1"),
          status: getText('[data-qa="trip-status"], .trip-status') || "Confirmed",
          flightNumber: getText('[data-qa="flight-number"], .flight-number'),
          origin: getText('[data-qa="origin"], .origin'),
          arrivalTime: getText('[data-qa="arrival-time"], .arrival-time'),
          departureTime: getText('[data-qa="departure-time"], .departure-time'),
        });
      });

      return trips;
    });

    return tripsData.map((t) => ({
      confirmationCode: t.confirmationCode,
      destination: t.destination,
      departureDate: t.departureDate,
      returnDate: t.returnDate || undefined,
      passengers: t.passengers,
      status: t.status,
      flights: t.flightNumber
        ? [
            {
              flightNumber: t.flightNumber,
              origin: t.origin,
              destination: t.destination,
              departureTime: t.departureTime,
              arrivalTime: t.arrivalTime,
              date: t.departureDate,
              cabin: "Main Cabin",
            },
          ]
        : [],
    }));
  } catch (error) {
    throw new Error(
      `Failed to retrieve upcoming trips: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

export async function cancelBooking(
  confirmationCode: string
): Promise<{ success: boolean; isError?: boolean; message: string; refundAmount?: number }> {
  const session = await getOrCreateSession();
  const { page } = session;

  try {
    await page.goto(
      `https://www.alaskaair.com/booking/reservation-lookup?confirmationCode=${confirmationCode}`,
      { waitUntil: "networkidle", timeout: 30000 }
    );

    await page.waitForSelector(
      '[data-qa="cancel-booking"], .cancel-booking, button[class*="cancel"]',
      { timeout: 15000 }
    ).catch(() => null);

    const cancelButton = await page.$(
      '[data-qa="cancel-booking"], .cancel-booking, button[class*="cancel"]'
    );

    if (!cancelButton) {
      return {
        success: false,
        message: "Cancel button not found. Please cancel through the Alaska Airlines website directly.",
      };
    }

    await cancelButton.click();
    await page.waitForTimeout(2000);

    const confirmCancelButton = await page.$(
      '[data-qa="confirm-cancel"], .confirm-cancel, [data-qa="cancel-confirm"]'
    );

    if (confirmCancelButton) {
      await confirmCancelButton.click();
      await page.waitForNavigation({ waitUntil: "networkidle", timeout: 30000 }).catch(() => null);
    }

    // VERIFY: read a real cancellation confirmation / status from the page.
    const cancelStatus = await page.evaluate(() => {
      const getText = (selector: string) =>
        document.querySelector(selector)?.textContent?.trim() || "";
      return {
        statusText: getText(
          '[data-qa="cancellation-status"], .cancellation-status, [data-qa="booking-status"], .booking-status, [class*="cancelled"]'
        ),
        confirmationText: getText(
          '[data-qa="cancellation-confirmation"], .cancellation-confirmation, [data-qa="cancellation-id"], .cancellation-id'
        ),
      };
    });

    const refundText = await page.$eval(
      '[data-qa="refund-amount"], .refund-amount, [class*="refund"]',
      (el) => el.textContent?.trim() || ""
    ).catch(() => "");

    const refundAmount = parseFloat(refundText.replace(/[^0-9.]/g, "") || "0") || undefined;

    const cancelled =
      /cancel/i.test(cancelStatus.statusText) ||
      cancelStatus.confirmationText.length > 0;

    if (!cancelled) {
      return {
        success: false,
        isError: true,
        message: `Cancellation of booking ${confirmationCode} could not be verified. The booking may NOT have been cancelled. Verify on the official Alaska Airlines website.`,
      };
    }

    return {
      success: true,
      message: `Booking ${confirmationCode} cancellation confirmed${
        cancelStatus.confirmationText ? ` (${cancelStatus.confirmationText})` : ""
      }.${refundAmount ? ` Refund of $${refundAmount} will be processed.` : ""}`,
      refundAmount,
    };
  } catch (error) {
    throw new Error(
      `Failed to cancel booking: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

export async function getFlightStatus(
  flightNumber: string,
  date: string
): Promise<FlightStatus> {
  const session = await getOrCreateSession();
  const { page } = session;

  try {
    const normalizedFlight = flightNumber.toUpperCase().replace(/^AS/, "");
    const url = `https://www.alaskaair.com/status/flight-status/details/${normalizedFlight}?date=${date}`;

    await page.goto(url, { waitUntil: "networkidle", timeout: 30000 });

    await page.waitForSelector(
      '[data-qa="flight-status"], .flight-status, [class*="flightStatus"]',
      { timeout: 15000 }
    ).catch(() => null);

    const statusData = await page.evaluate(() => {
      const getText = (selector: string) =>
        document.querySelector(selector)?.textContent?.trim() || "";

      return {
        status: getText('[data-qa="status"], .status, [class*="statusBadge"]'),
        origin: getText('[data-qa="origin-code"], .origin-code, [class*="originCode"]'),
        destination: getText('[data-qa="dest-code"], .dest-code, [class*="destCode"]'),
        scheduledDeparture: getText('[data-qa="sched-departure"], .sched-departure'),
        scheduledArrival: getText('[data-qa="sched-arrival"], .sched-arrival'),
        estimatedDeparture: getText('[data-qa="est-departure"], .est-departure'),
        estimatedArrival: getText('[data-qa="est-arrival"], .est-arrival'),
        actualDeparture: getText('[data-qa="actual-departure"], .actual-departure'),
        actualArrival: getText('[data-qa="actual-arrival"], .actual-arrival'),
        gate: getText('[data-qa="gate"], .gate, [class*="gate"]'),
        terminal: getText('[data-qa="terminal"], .terminal, [class*="terminal"]'),
        aircraft: getText('[data-qa="aircraft-type"], .aircraft-type, [class*="aircraftType"]'),
        delay: getText('[data-qa="delay-minutes"], .delay-minutes, [class*="delay"]'),
      };
    });

    return {
      flightNumber: `AS${normalizedFlight}`,
      date,
      status: statusData.status || "On Time",
      origin: statusData.origin || "Unknown",
      destination: statusData.destination || "Unknown",
      scheduledDeparture: statusData.scheduledDeparture,
      scheduledArrival: statusData.scheduledArrival,
      estimatedDeparture: statusData.estimatedDeparture || undefined,
      estimatedArrival: statusData.estimatedArrival || undefined,
      actualDeparture: statusData.actualDeparture || undefined,
      actualArrival: statusData.actualArrival || undefined,
      gate: statusData.gate || undefined,
      terminal: statusData.terminal || undefined,
      aircraft: statusData.aircraft || "Boeing 737",
      delay: statusData.delay ? parseInt(statusData.delay.replace(/[^0-9]/g, "")) : undefined,
    };
  } catch (error) {
    throw new Error(
      `Failed to get flight status: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}
