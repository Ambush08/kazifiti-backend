const getTimestamp = () => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Nairobi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());

  const field = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? "";

  return `${field("year")}${field("month")}${field("day")}${field("hour")}${field("minute")}${field("second")}`;
};

export default getTimestamp;
