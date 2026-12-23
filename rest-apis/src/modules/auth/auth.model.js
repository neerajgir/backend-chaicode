import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { PASSWORD_MIN_LENGTH } from './dto/password.rule.js';

const userSchema = mongoose.Schema({
    name: {
        type: String,
        trim: true,
        minlength: 2,
        maxlength: 50,
        required: [true, 'Name is required']
    },
    email: {
        type: String,
        trim: true,

        required: [true, 'Email is required'],
        unique: true,
        lowercase: true,
    },
    password: {
        type: String,
        required: [true, 'Password is required'],
        minlength: PASSWORD_MIN_LENGTH,
        select: false
        //we know
    },
    role: {
        type: String,
        enum: ["customer", "seller", "admin"],
        default: "customer"
    },
    isVerified: {
        type: Boolean,
        default: false
    },
    verificationToken: { type: String, select: false },
    verificationTokenExpires: { type: Date, select: false },
    refreshToken: { type: String, select: false },
    resetPasswordToken: { type: String, select: false },
    resetPasswordExpires: { type: Date, select: false }
}, {timestamps: true});

userSchema.pre("save", async function () {
  if (!this.isModified("password")) return;
  this.password = await bcrypt.hash(this.password, 10);
});


userSchema.methods.comparePassword = async function (clearTextPassword) {
    return bcrypt.compare(clearTextPassword, this.password);
};

export default mongoose.model("User", userSchema);