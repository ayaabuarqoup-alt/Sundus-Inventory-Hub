import { Router, type IRouter } from "express";
import healthRouter from "./health";
import sundusAuthRouter from "./sundus-auth";
import sundusWorkspaceRouter from "./sundus-workspace";

const router: IRouter = Router();

router.use(healthRouter);
router.use("/sundus-auth", sundusAuthRouter);
router.use("/sundus-workspace", sundusWorkspaceRouter);

export default router;
