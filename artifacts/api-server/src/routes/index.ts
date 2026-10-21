import { Router, type IRouter } from "express";
import healthRouter from "./health";
import sundusAuthRouter from "./sundus-auth";

const router: IRouter = Router();

router.use(healthRouter);
router.use("/sundus-auth", sundusAuthRouter);

export default router;
