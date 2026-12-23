import express from "express";
import cookieParser from "cookie-parser";
import cors from 'cors';
import { rateLimit } from 'express-rate-limit';
import authRoute from "./modules/auth/auth.routes.js";
import ApiError from "./common/utils/api-error.js";


const app = express();
app.use(
  cors({
    origin: process.env.CLIENT_URL,
    credentials: true, // Allow cookies/auth headers across origins
  })
);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 10, // max 10 requests per IP per window
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { message: 'Too many authentication attempts, please try again later.' },
});

app.use('/api/auth', authLimiter);
app.use("/api/auth", authRoute);

app.all("{*path}", (req, res) => {
  throw ApiError.notFound(`Route ${req.originalUrl} not found`);
});

app.use((err, req, res, next) => {
  const statusCode = err.statusCode || 500;
  const message =
    statusCode >= 500 && !err.isOperational ? "Internal Server Error" : err.message;
  res.status(statusCode).json({ success: false, message });
})

export default app;