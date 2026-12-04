import { Bot } from "grammy";
import { Env } from "../types";
import { registerStartCommand } from "./start";
import { registerHelpCommand } from "./help";
import { registerBtcCommand } from "./btc";
import { registerMyIdCommand } from "./myid";

export function registerAllCommands(bot: Bot, env: Env) {
  registerStartCommand(bot);
  registerHelpCommand(bot);
  registerMyIdCommand(bot);
  registerBtcCommand(bot, env); // ✅ Oper env ke sini
}