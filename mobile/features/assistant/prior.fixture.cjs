const { addDays } = require("../reports/model.cjs");
function prior() {
  const arrivalDate = "2025-01-01",
    archivedAt = "2025-02-10";
  const reports = {};
  for (let i = 0; i < 41; i++) {
    const date = addDays(arrivalDate, i);
    reports[date] = {
      date,
      sacks: i < 40 ? 0.16 : 0,
      deaths: i === 1 ? 4 : 0,
      consumed: 0,
      heating: null,
      products:
        i === 5
          ? [
              {
                id: "entry",
                catalogId: "veta",
                name: "Vitamine fictive",
                unit: "g",
                quantity: 50,
                price: 20,
              },
            ]
          : [],
    };
  }
  return {
    id: "previous",
    name: "École 2025",
    arrivalDate,
    archived: true,
    archivedAt,
    received: 100,
    live: 0,
    deaths: 4,
    consumed: 0,
    feedCostMode: "manual",
    costs: 95000,
    manualExpenses: [
      {
        id: "food",
        category: "feedManual",
        date: arrivalDate,
        label: "Aliment",
        amount: 96000,
      },
    ],
    reports,
    sales: 0,
    saleDelta: 288000,
    salesRecords: {
      [archivedAt]: { date: archivedAt, quantity: 96, net: 288000 },
    },
  };
}
module.exports = { prior };
