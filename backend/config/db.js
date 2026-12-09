import mongoose from 'mongoose';

const connectDB = async (uri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/tradegate') => {
  await mongoose.connect(uri);
  if (process.env.NODE_ENV !== 'test') {
    console.log(`MongoDB connected: ${mongoose.connection.host}`);
  }
  return mongoose.connection;
};

export default connectDB;
