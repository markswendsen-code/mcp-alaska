#!/usr/bin/env node

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ErrorCode,
  ListToolsRequestSchema,
  McpError,
} from "@modelcontextprotocol/sdk/types.js";

import {
  login,
  searchFlights,
  getFlightDetails,
  selectFlight,
  getSeatMap,
  selectSeat,
  getBooking,
  checkIn,
  getMileageBalance,
  getUpcomingTrips,
  cancelBooking,
  getFlightStatus,
  closeSession,
} from "./browser.js";

const server = new Server(
  {
    name: "@striderlabs/mcp-alaska",
    version: "1.0.0",
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      {
        name: "alaska_login",
        description:
          "Log in to Alaska Airlines account. Required for account-specific operations like viewing mileage balance, upcoming trips, and managing bookings.",
        inputSchema: {
          type: "object",
          properties: {
            email: {
              type: "string",
              description: "Alaska Airlines account email address",
            },
            password: {
              type: "string",
              description: "Alaska Airlines account password",
            },
          },
          required: ["email", "password"],
        },
      },
      {
        name: "alaska_search_flights",
        description:
          "Search for available Alaska Airlines flights between two airports on a specific date.",
        inputSchema: {
          type: "object",
          properties: {
            origin: {
              type: "string",
              description: "Origin airport code (e.g., SEA, LAX, SFO)",
            },
            destination: {
              type: "string",
              description: "Destination airport code (e.g., SEA, LAX, SFO)",
            },
            date: {
              type: "string",
              description: "Travel date in YYYY-MM-DD format",
            },
            passengers: {
              type: "number",
              description: "Number of passengers (default: 1)",
              default: 1,
            },
            cabin_class: {
              type: "string",
              description:
                "Cabin class: economy, premium-economy, or first-class",
              enum: ["economy", "premium-economy", "first-class"],
              default: "economy",
            },
          },
          required: ["origin", "destination", "date"],
        },
      },
      {
        name: "alaska_get_flight_details",
        description:
          "Get detailed information about a specific flight including amenities, baggage policy, and on-time performance.",
        inputSchema: {
          type: "object",
          properties: {
            flight_id: {
              type: "string",
              description:
                "Flight ID returned from alaska_search_flights or flight number (e.g., AS123)",
            },
          },
          required: ["flight_id"],
        },
      },
      {
        name: "alaska_select_flight",
        description:
          "Select a flight for booking. Use after alaska_search_flights to choose a specific flight.",
        inputSchema: {
          type: "object",
          properties: {
            flight_id: {
              type: "string",
              description: "Flight ID from alaska_search_flights results",
            },
          },
          required: ["flight_id"],
        },
      },
      {
        name: "alaska_get_seat_map",
        description:
          "Get the seat map for a flight showing available and occupied seats across all cabin classes.",
        inputSchema: {
          type: "object",
          properties: {
            flight_id: {
              type: "string",
              description: "Flight ID or flight number",
            },
          },
          required: ["flight_id"],
        },
      },
      {
        name: "alaska_select_seat",
        description:
          "Select a specific seat on a flight (may incur seat-selection fees). Use alaska_get_seat_map first to see available seats. Requires confirm:true to actually select the seat.",
        inputSchema: {
          type: "object",
          properties: {
            flight_id: {
              type: "string",
              description: "Flight ID or flight number",
            },
            seat: {
              type: "string",
              description:
                'Seat identifier (e.g., "12A", "23F", "4C")',
            },
            confirm: {
              type: "boolean",
              description:
                "Must be true to actually select the seat. If false or omitted, returns a preview only and does NOT select.",
              default: false,
            },
          },
          required: ["flight_id", "seat"],
        },
      },
      {
        name: "alaska_get_booking",
        description:
          "Retrieve booking details using a confirmation code. Returns passenger info, flight details, and booking status.",
        inputSchema: {
          type: "object",
          properties: {
            confirmation_code: {
              type: "string",
              description: "6-character Alaska Airlines confirmation code (e.g., ABCDEF)",
            },
          },
          required: ["confirmation_code"],
        },
      },
      {
        name: "alaska_check_in",
        description:
          "Check in for an Alaska Airlines flight using the confirmation code. Opens within 24 hours of departure. Requires confirm:true to actually check in.",
        inputSchema: {
          type: "object",
          properties: {
            confirmation_code: {
              type: "string",
              description: "6-character Alaska Airlines confirmation code",
            },
            confirm: {
              type: "boolean",
              description:
                "Must be true to actually check in. If false or omitted, returns a preview only and does NOT check in.",
              default: false,
            },
          },
          required: ["confirmation_code"],
        },
      },
      {
        name: "alaska_get_mileage_balance",
        description:
          "Get the Alaska Airlines Mileage Plan balance and elite status. Requires being logged in.",
        inputSchema: {
          type: "object",
          properties: {},
          required: [],
        },
      },
      {
        name: "alaska_get_upcoming_trips",
        description:
          "Get a list of upcoming trips associated with the logged-in account. Requires being logged in.",
        inputSchema: {
          type: "object",
          properties: {},
          required: [],
        },
      },
      {
        name: "alaska_cancel_booking",
        description:
          "Cancel an Alaska Airlines booking. Check cancellation policy before cancelling as fees may apply. Requires confirm:true to actually cancel.",
        inputSchema: {
          type: "object",
          properties: {
            confirmation_code: {
              type: "string",
              description: "6-character Alaska Airlines confirmation code",
            },
            confirm: {
              type: "boolean",
              description:
                "Must be true to actually cancel the booking. If false or omitted, returns a preview only and does NOT cancel.",
              default: false,
            },
          },
          required: ["confirmation_code"],
        },
      },
      {
        name: "alaska_get_flight_status",
        description:
          "Get real-time status for an Alaska Airlines flight including departure/arrival times, gate, and delays.",
        inputSchema: {
          type: "object",
          properties: {
            flight_number: {
              type: "string",
              description: "Alaska Airlines flight number (e.g., AS123 or 123)",
            },
            date: {
              type: "string",
              description: "Flight date in YYYY-MM-DD format",
            },
          },
          required: ["flight_number", "date"],
        },
      },
    ],
  };
});

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  try {
    switch (name) {
      case "alaska_login": {
        const { email, password } = args as { email: string; password: string };
        if (!email || !password) {
          throw new McpError(ErrorCode.InvalidParams, "Email and password are required");
        }
        const result = await login(email, password);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(result, null, 2),
            },
          ],
        };
      }

      case "alaska_search_flights": {
        const {
          origin,
          destination,
          date,
          passengers = 1,
          cabin_class = "economy",
        } = args as {
          origin: string;
          destination: string;
          date: string;
          passengers?: number;
          cabin_class?: string;
        };

        if (!origin || !destination || !date) {
          throw new McpError(
            ErrorCode.InvalidParams,
            "Origin, destination, and date are required"
          );
        }

        const result = await searchFlights(origin, destination, date, passengers, cabin_class);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(result, null, 2),
            },
          ],
        };
      }

      case "alaska_get_flight_details": {
        const { flight_id } = args as { flight_id: string };
        if (!flight_id) {
          throw new McpError(ErrorCode.InvalidParams, "flight_id is required");
        }
        const result = await getFlightDetails(flight_id);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(result, null, 2),
            },
          ],
        };
      }

      case "alaska_select_flight": {
        const { flight_id } = args as { flight_id: string };
        if (!flight_id) {
          throw new McpError(ErrorCode.InvalidParams, "flight_id is required");
        }
        const result = await selectFlight(flight_id);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(result, null, 2),
            },
          ],
        };
      }

      case "alaska_get_seat_map": {
        const { flight_id } = args as { flight_id: string };
        if (!flight_id) {
          throw new McpError(ErrorCode.InvalidParams, "flight_id is required");
        }
        const result = await getSeatMap(flight_id);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(result, null, 2),
            },
          ],
        };
      }

      case "alaska_select_seat": {
        const { flight_id, seat, confirm } = args as { flight_id: string; seat: string; confirm?: boolean };
        if (!flight_id || !seat) {
          throw new McpError(ErrorCode.InvalidParams, "flight_id and seat are required");
        }
        if (confirm !== true) {
          return {
            content: [
              {
                type: "text",
                text: JSON.stringify(
                  {
                    preview: true,
                    action: "select_seat",
                    flight_id,
                    seat,
                    message: `PREVIEW ONLY. This WOULD select seat ${seat} on flight ${flight_id}, which may incur a seat-selection fee. No seat has been selected. Re-run with confirm:true to actually select the seat.`,
                  },
                  null,
                  2
                ),
              },
            ],
          };
        }
        const result = await selectSeat(flight_id, seat);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(result, null, 2),
            },
          ],
        };
      }

      case "alaska_get_booking": {
        const { confirmation_code } = args as { confirmation_code: string };
        if (!confirmation_code) {
          throw new McpError(ErrorCode.InvalidParams, "confirmation_code is required");
        }
        const result = await getBooking(confirmation_code);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(result, null, 2),
            },
          ],
        };
      }

      case "alaska_check_in": {
        const { confirmation_code, confirm } = args as { confirmation_code: string; confirm?: boolean };
        if (!confirmation_code) {
          throw new McpError(ErrorCode.InvalidParams, "confirmation_code is required");
        }
        if (confirm !== true) {
          return {
            content: [
              {
                type: "text",
                text: JSON.stringify(
                  {
                    preview: true,
                    action: "check_in",
                    confirmation_code,
                    message: `PREVIEW ONLY. This WOULD check in the booking ${confirmation_code} for its flight(s). No check-in has been performed. Re-run with confirm:true to actually check in.`,
                  },
                  null,
                  2
                ),
              },
            ],
          };
        }
        const result = await checkIn(confirmation_code);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(result, null, 2),
            },
          ],
        };
      }

      case "alaska_get_mileage_balance": {
        const result = await getMileageBalance();
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(result, null, 2),
            },
          ],
        };
      }

      case "alaska_get_upcoming_trips": {
        const result = await getUpcomingTrips();
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(result, null, 2),
            },
          ],
        };
      }

      case "alaska_cancel_booking": {
        const { confirmation_code, confirm } = args as { confirmation_code: string; confirm?: boolean };
        if (!confirmation_code) {
          throw new McpError(ErrorCode.InvalidParams, "confirmation_code is required");
        }
        if (confirm !== true) {
          return {
            content: [
              {
                type: "text",
                text: JSON.stringify(
                  {
                    preview: true,
                    action: "cancel_booking",
                    confirmation_code,
                    message: `PREVIEW ONLY. This WOULD cancel booking ${confirmation_code}. Cancellation may be irreversible and fees may apply. No cancellation has been performed. Re-run with confirm:true to actually cancel.`,
                  },
                  null,
                  2
                ),
              },
            ],
          };
        }
        const result = await cancelBooking(confirmation_code);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(result, null, 2),
            },
          ],
        };
      }

      case "alaska_get_flight_status": {
        const { flight_number, date } = args as { flight_number: string; date: string };
        if (!flight_number || !date) {
          throw new McpError(ErrorCode.InvalidParams, "flight_number and date are required");
        }
        const result = await getFlightStatus(flight_number, date);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(result, null, 2),
            },
          ],
        };
      }

      default:
        throw new McpError(ErrorCode.MethodNotFound, `Unknown tool: ${name}`);
    }
  } catch (error) {
    if (error instanceof McpError) {
      throw error;
    }
    throw new McpError(
      ErrorCode.InternalError,
      `Tool execution failed: ${error instanceof Error ? error.message : String(error)}`
    );
  }
});

process.on("SIGINT", async () => {
  await closeSession();
  process.exit(0);
});

process.on("SIGTERM", async () => {
  await closeSession();
  process.exit(0);
});

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Alaska Airlines MCP server running on stdio");
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
