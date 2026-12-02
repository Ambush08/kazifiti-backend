import { UploadApiOptions } from "cloudinary";
import cloudinary from "../config/cloudinary.js";
import { AppError } from "../errors/AppError.js";

const uploadToCloudinary = async (filePath: string, options: UploadApiOptions = {}) => {
  try {
    const upoadResult = await cloudinary.uploader.upload(filePath, options);

    return {
      url: upoadResult.secure_url,
      publicId: upoadResult.public_id,
    };
  } catch (error) {
    throw new AppError(502, "Failed to upload logo to cloudinary", {
      cause: error,
    });
  }
};

export default uploadToCloudinary;
