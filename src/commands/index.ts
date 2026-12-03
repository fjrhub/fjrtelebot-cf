import { Bot } from "grammy";
import { Env } from "../types";
import { registerStartCommand } from "./start";
import { registerHelpCommand } from "./help";
import { registerBtcCommand } from "./btc";

export function registerAllCommands(bot: Bot, env: Env) {
  registerStartCommand(bot);
  registerHelpCommand(bot);
  registerBtcCommand(bot, env); // ✅ Oper env ke sini
}