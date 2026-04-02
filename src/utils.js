const dayjs = require("dayjs");

const isValidDate = (value) => dayjs(value).isValid();

const centsToCurrency = (value) => {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0
  }).format((value || 0) / 100);
};

module.exports = {
  isValidDate,
  centsToCurrency
};
